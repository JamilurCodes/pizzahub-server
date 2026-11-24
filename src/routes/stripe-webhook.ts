import type { Request, Response } from "express";
import { MongoServerError, ObjectId } from "mongodb";
import type Stripe from "stripe";
import { env } from "../config/env.js";
import { transactions, users } from "../db/mongo.js";
import { addDays } from "../lib/mappers.js";
import { getStripe } from "../lib/stripe.js";
import type { TransactionDocument } from "../types.js";

function baseTransaction(session: Stripe.Checkout.Session): TransactionDocument | null {
  if (session.metadata?.kind !== "premium") return null;

  const vendorId = session.metadata.vendorId;

  if (!vendorId || !ObjectId.isValid(vendorId)) return null;

  return {
    _id: new ObjectId(),
    vendorId: new ObjectId(vendorId),
    plan: "premium",
    amount: session.amount_total ?? env.STRIPE_PREMIUM_AMOUNT,
    currency: session.currency ?? env.STRIPE_CURRENCY,
    stripeSessionId: session.id,
    stripeSubscriptionId:
      typeof session.subscription === "string"
        ? session.subscription
        : (session.subscription?.id ?? null),
    status: "pending",
    createdAt: new Date(),
  };
}

async function insertOnce(record: TransactionDocument) {
  try {
    await transactions.insertOne(record);
    return true;
  } catch (error) {
    // The unique index on stripeSessionId makes retries idempotent.
    if (error instanceof MongoServerError && error.code === 11000) return false;
    throw error;
  }
}

async function activatePremium(session: Stripe.Checkout.Session) {
  const record = baseTransaction(session);

  if (!record) return;

  record.status = "succeeded";

  const inserted = await insertOnce(record);

  if (!inserted) return;

  const now = new Date();

  await users.updateOne(
    { _id: record.vendorId },
    {
      $set: {
        subscriptionPlan: "premium",
        subscriptionExpiresAt: addDays(now, env.STRIPE_PREMIUM_DAYS),
        updatedAt: now,
      },
    },
  );
}

async function recordFailedPayment(session: Stripe.Checkout.Session) {
  const record = baseTransaction(session);

  if (!record) return;

  record.status = "failed";
  await insertOnce(record);
}

export async function stripeWebhookHandler(req: Request, res: Response) {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    res.status(503).json({ message: "Stripe webhook is not configured" });
    return;
  }

  const signature = req.headers["stripe-signature"];

  if (typeof signature !== "string") {
    res.status(400).json({ message: "Missing Stripe signature" });
    return;
  }

  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ message: "Expected a raw request body" });
    return;
  }

  let event: Stripe.Event;

  try {
    event = getStripe().webhooks.constructEvent(
      req.body,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    res.status(400).json({ message: "Invalid Stripe signature" });
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;

        // Never activate Premium before Stripe confirms the money moved.
        if (session.payment_status === "paid") {
          await activatePremium(session);
        }

        break;
      }
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        await recordFailedPayment(event.data.object);
        break;
      }
      default:
        break;
    }
  } catch (error) {
    console.error("[stripe] Failed to process webhook", error);
    res.status(500).json({ message: "Webhook handling failed" });
    return;
  }

  res.json({ received: true });
}
