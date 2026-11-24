import { ObjectId } from "mongodb";
import { users } from "../db/mongo.js";
import type {
  AuthUser,
  Role,
  SubscriptionPlan,
  UserDocument,
  VendorSummary,
} from "../types.js";

export function isPremium(user: {
  subscriptionPlan?: SubscriptionPlan;
  subscriptionExpiresAt?: Date | null;
}) {
  if (user.subscriptionPlan !== "premium") return false;
  if (!user.subscriptionExpiresAt) return true;

  return user.subscriptionExpiresAt.getTime() > Date.now();
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function toAuthUser(doc: UserDocument): AuthUser {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    email: doc.email,
    image: doc.image ?? null,
    role: (doc.role ?? "customer") as Role,
    isBlocked: doc.isBlocked === true,
    businessName: doc.businessName ?? null,
    subscriptionPlan: isPremium(doc) ? "premium" : "free",
    subscriptionExpiresAt: doc.subscriptionExpiresAt ?? null,
  };
}

export function toVendorSummary(doc: UserDocument): VendorSummary {
  return {
    id: doc._id.toHexString(),
    name: doc.businessName?.trim() || doc.name,
    businessName: doc.businessName ?? null,
    image: doc.image ?? null,
    premium: isPremium(doc),
  };
}

export async function vendorsByIds(ids: ObjectId[]) {
  if (ids.length === 0) return new Map<string, VendorSummary>();

  const unique = [...new Set(ids.map((id) => id.toHexString()))].map(
    (id) => new ObjectId(id),
  );

  const docs = await users
    .find({ _id: { $in: unique } })
    .project<UserDocument>({ name: 1, businessName: 1, image: 1, subscriptionPlan: 1, subscriptionExpiresAt: 1 })
    .toArray();

  return new Map(docs.map((doc) => [doc._id.toHexString(), toVendorSummary(doc)]));
}

export async function attachVendors<T extends { vendorId: ObjectId }>(items: T[]) {
  const vendorMap = await vendorsByIds(items.map((item) => item.vendorId));

  return items.map((item) => ({
    ...item,
    vendor: vendorMap.get(item.vendorId.toHexString()) ?? null,
  }));
}
