import { Router } from "express";
import { env } from "../config/env.js";
import { HttpError } from "../lib/http-error.js";
import { isPremium } from "../lib/mappers.js";
import { requireUser } from "../lib/request-auth.js";
import { getStripe } from "../lib/stripe.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const subscriptionsRouter = Router();

subscriptionsRouter.use(requireAuth, requireRole("vendor"));

subscriptionsRouter.get("/status", (req, res) => {
  const user = requireUser(req);

  res.json({
    subscription: {
      // Report the effective plan: an expired Premium subscription must read
      // as free so the UI and the payment poll do not show a stale upgrade.
      plan: isPremium(user) ? "premium" : "free",
      expiresAt: user.subscriptionExpiresAt,
    },
  });
});

subscriptionsRouter.post("/checkout", async (req, res) => {
  const user = requireUser(req);

  // Only an unexpired subscription blocks a new checkout; otherwise a vendor
  // whose Premium lapsed could never buy it again.
  if (isPremium(user)) {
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
