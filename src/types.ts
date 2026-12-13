import type { ObjectId } from "mongodb";

export type Role = "customer" | "vendor" | "admin";

export type MenuStatus = "pending" | "approved" | "rejected" | "inactive";

export type OrderStatus = "pending" | "accepted" | "rejected" | "cancelled";

export type SubscriptionPlan = "free" | "premium";

export type TransactionStatus = "pending" | "succeeded" | "failed";

export const MENU_CATEGORIES = [
  "Classic Pizzas",
  "Vegetarian Pizzas",
  "Meat Lovers",
  "Specialty / Gourmet Pizzas",
  "Sides & Appetizers",
  "Beverages & Desserts",
] as const;

export type MenuCategory = (typeof MENU_CATEGORIES)[number];

export const ROLES = ["customer", "vendor", "admin"] as const;

export type UserDocument = {
  _id: ObjectId;
  name: string;
  email: string;
  image?: string | null;
  role?: Role;
  isBlocked?: boolean;
  businessName?: string | null;
  subscriptionPlan?: SubscriptionPlan;
  subscriptionExpiresAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  isBlocked: boolean;
  businessName: string | null;
  subscriptionPlan: SubscriptionPlan;
  subscriptionExpiresAt: Date | null;
};

export type MenuItemDocument = {
  _id: ObjectId;
  vendorId: ObjectId;
  itemName: string;
  category: MenuCategory;
  description: string;
  price: number;
  location: string;
  images: string[];
  status: MenuStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type OrderDocument = {
  _id: ObjectId;
  itemId: ObjectId;
  vendorId: ObjectId;
  customerId: ObjectId;
  /** Snapshot so orders survive menu item deletion. */
  itemName: string;
  itemImage: string | null;
  price: number;
  deliveryDate: Date;
  deliveryAddress: string;
  message?: string | null;
  status: OrderStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type TransactionDocument = {
  _id: ObjectId;
  vendorId: ObjectId;
  plan: SubscriptionPlan;
  amount: number;
  currency: string;
  stripeSessionId: string;
  stripeSubscriptionId?: string | null;
  status: TransactionStatus;
  createdAt: Date;
  /**
   * Set when a webhook claims this session for activation. It keeps concurrent
   * or replayed Stripe deliveries from extending the same subscription twice.
   */
  fulfilledAt?: Date;
};

export type VendorSummary = {
  id: string;
  name: string;
  businessName: string | null;
  image: string | null;
  premium: boolean;
};

export const PREMIUM_ACTIVE_ITEM_LIMIT = Number.POSITIVE_INFINITY;
export const FREE_ACTIVE_ITEM_LIMIT = 3;
