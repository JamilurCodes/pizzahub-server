import Stripe from "stripe";
import { env } from "../config/env.js";
import { HttpError } from "./http-error.js";

let client: Stripe | null = null;

export function getStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    throw new HttpError(503, "Payments are not configured yet");
  }

  client ??= new Stripe(env.STRIPE_SECRET_KEY);
  return client;
}
