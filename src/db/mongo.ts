import { MongoClient } from "mongodb";
import { env } from "../config/env.js";
import type {
  MenuItemDocument,
  OrderDocument,
  TransactionDocument,
  UserDocument,
} from "../types.js";

const client = new MongoClient(env.MONGODB_URI, {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 10_000,
});

const db = client.db(env.DB_NAME);

/** Better Auth owns this collection; the API only reads/updates business fields. */
export const users = db.collection<UserDocument>("user");
export const menuItems = db.collection<MenuItemDocument>("menuItems");
export const orders = db.collection<OrderDocument>("orders");
export const transactions = db.collection<TransactionDocument>("transactions");

export async function connectDb() {
  await client.connect();
  await ensureIndexes();
}

export async function closeDb() {
  await client.close();
}

// MongoDB index creation is idempotent: calling createIndex on existing indexes is safe and efficient.
// This function relies on that behavior to ensure required indexes exist on every startup.
async function ensureIndexes() {
  await Promise.all([
    menuItems.createIndex({ status: 1, category: 1 }),
    menuItems.createIndex({ vendorId: 1, status: 1 }),
    menuItems.createIndex({ createdAt: -1 }),
    orders.createIndex({ customerId: 1, createdAt: -1 }),
    orders.createIndex({ vendorId: 1, status: 1 }),
    orders.createIndex({ itemId: 1, deliveryDate: 1 }),
    transactions.createIndex(
      { stripeSessionId: 1 },
      { unique: true, name: "stripeSessionId_unique" },
    ),
    transactions.createIndex({ vendorId: 1, createdAt: -1 }),
  ]);
}
