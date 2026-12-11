import { Router } from "express";
import { env } from "../config/env.js";
import { HttpError } from "../lib/http-error.js";
import { requireUser } from "../lib/request-auth.js";
import { getStripe } from "../lib/stripe.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const subscriptionsRouter = Router();

subscriptionsRouter.use(requireAuth, requireRole("vendor"));

subscriptionsRouter.get("/status", (req, res) => {
  const user = requireUser(req);

  res.json({
    subscription: {
      plan: user.subscriptionPlan,
      expiresAt: user.subscriptionExpiresAt,
    },
  });
});

subscriptionsRouter.post("/checkout", async (req, res) => {
  const user = requireUser(req);

  if (user.subscriptionPlan === "premium") {
    throw new HttpError(409, "Your Premium subscription is already active");
  }

  const stripe = getStripe();

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: user.email,
    client_reference_id: user.id,
    metadata: {
      kind: "premium",
      vendorId: user.id,
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: env.STRIPE_CURRENCY,
          unit_amount: env.STRIPE_PREMIUM_AMOUNT,
          product_data: {
            name: `PizzaHub Premium — ${env.STRIPE_PREMIUM_DAYS} days`,
            description:
              "Unlimited active menu items, a Premium badge and featured placement on the homepage.",
          },
        },
      },
    ],
    success_url: `${env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.CLIENT_URL}/payment/cancel`,
  });

  if (!session.url) {
    throw new HttpError(502, "Stripe did not return a checkout URL");
  }

  res.status(201).json({ url: session.url, sessionId: session.id });
});
