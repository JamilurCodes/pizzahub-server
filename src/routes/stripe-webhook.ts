import type { Request, Response } from "express";
import {
  MongoServerError,
  ObjectId,
  type WithId,
} from "mongodb";
import type Stripe from "stripe";
import { env } from "../config/env.js";
import { transactions, users } from "../db/mongo.js";
import { addDays, isPremium } from "../lib/mappers.js";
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

function isDuplicateKey(error: unknown) {
  return error instanceof MongoServerError && error.code === 11000;
}

/**
 * Claims a checkout session exactly once, then grants Premium.
 *
 * The transaction row is the idempotency record. `fulfilledAt` is written
 * before the user update so a replay (or two webhook deliveries racing) cannot
 * extend the same subscription twice. If the user update fails, the claim is
 * released again and the handler returns 500 so Stripe retries the event.
 */
async function activatePremium(session: Stripe.Checkout.Session) {
  const record = baseTransaction(session);

  if (!record) return;

  const now = new Date();
  let claimed: WithId<TransactionDocument> | null = null;

  try {
    claimed = await transactions.findOneAndUpdate(
      {
        stripeSessionId: record.stripeSessionId,
        status: { $ne: "succeeded" },
        fulfilledAt: { $exists: false },
      },
      {
        $setOnInsert: record,
        $set: { fulfilledAt: now },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    // A concurrent delivery already inserted or claimed this session.
    if (isDuplicateKey(error)) return;
    throw error;
  }

  if (!claimed) return;

  try {
    const vendor = await users.findOne({ _id: record.vendorId });

    if (vendor) {
      const currentExpiry = vendor.subscriptionExpiresAt;

      // Extend an already-active plan instead of shortening it on renewal.
      const base = isPremium(vendor) && currentExpiry && currentExpiry > now ? currentExpiry : now;

      await users.updateOne(
        { _id: record.vendorId },
        {
          $set: {
            subscriptionPlan: "premium",
            subscriptionExpiresAt: addDays(base, env.STRIPE_PREMIUM_DAYS),
            updatedAt: now,
          },
        },
      );
    }

    await transactions.updateOne(
      { _id: claimed._id },
      { $set: { status: "succeeded" } },
    );
  } catch (error) {
    await transactions
      .updateOne({ _id: claimed._id }, { $unset: { fulfilledAt: "" } })
      .catch(() => undefined);

    throw error;
  }
}

async function recordFailedPayment(session: Stripe.Checkout.Session) {
  const record = baseTransaction(session);

  if (!record) return;

  record.status = "failed";

  try {
    // Never overwrite a succeeded row for the same checkout session.
    await transactions.updateOne(
      { stripeSessionId: record.stripeSessionId },
      { $setOnInsert: record },
      { upsert: true },
    );
  } catch (error) {
    if (isDuplicateKey(error)) return;
    throw error;
  }
}

export async function stripeWebhookHandler(req: Request, res: Response) {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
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
