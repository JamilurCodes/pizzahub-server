import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  DB_NAME: z.string().min(1).default("pizzahub"),
  BETTER_AUTH_URL: z.string().url("BETTER_AUTH_URL must be an absolute URL"),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PREMIUM_AMOUNT: z.coerce.number().int().min(100).default(1999),
  STRIPE_CURRENCY: z.string().min(3).max(3).default("usd"),
  STRIPE_PREMIUM_DAYS: z.coerce.number().int().min(1).default(30),
  IMGBB_API_KEY: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");

  throw new Error(`Invalid environment configuration:\n${details}`);
}

export const env = {
  ...parsed.data,
  BETTER_AUTH_URL: parsed.data.BETTER_AUTH_URL.replace(/\/+$/, ""),
  CLIENT_URL: parsed.data.CLIENT_URL.replace(/\/+$/, ""),
  isProduction: parsed.data.NODE_ENV === "production",
};

export function requireStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY on the server.");
  }

  return env.STRIPE_SECRET_KEY;
}
