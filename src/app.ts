import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { adminRouter } from "./routes/admin.js";
import { meRouter } from "./routes/me.js";
import { menuRouter } from "./routes/menu.js";
import { ordersRouter } from "./routes/orders.js";
import { stripeWebhookHandler } from "./routes/stripe-webhook.js";
import { subscriptionsRouter } from "./routes/subscriptions.js";
import { uploadsRouter } from "./routes/uploads.js";
import { vendorRouter } from "./routes/vendor.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    }),
  );

  // Stripe signs the raw body, so this route must be registered before the
  // JSON parser turns it into an object.
  app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    stripeWebhookHandler,
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  const health = (_req: express.Request, res: express.Response) => {
    res.json({ status: "ok", uptime: process.uptime() });
  };

  app.get("/health", health);
  app.get("/api/health", health);

  app.use("/api/me", meRouter);
  app.use("/api/menu", menuRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/vendor", vendorRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/subscriptions", subscriptionsRouter);
  app.use("/api/uploads", uploadsRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
