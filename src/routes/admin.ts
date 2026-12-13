import { Router } from "express";
import type { Filter } from "mongodb";
import { z } from "zod";
import { menuItems, orders, transactions, users } from "../db/mongo.js";
import { HttpError } from "../lib/http-error.js";
import { attachVendors, isPremium, vendorsByIds } from "../lib/mappers.js";
import { requireUser } from "../lib/request-auth.js";
import { serialize } from "../lib/serialize.js";
import { assertCanActivateItem } from "../lib/subscription.js";
import {
  escapeRegex,
  objectIdSchema,
  paginationSchema,
  parse,
  toObjectId,
} from "../lib/validation.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  MENU_CATEGORIES,
  ROLES,
  type MenuItemDocument,
  type UserDocument,
} from "../types.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

const usersQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(80).optional(),
  role: z.enum(ROLES).optional(),
});

const menuQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(80).optional(),
  status: z.enum(["pending", "approved", "rejected", "inactive"]).optional(),
});

adminRouter.get("/overview", async (_req, res) => {
  const [totalUsers, totalVendors, totalCustomers, totalItems, pendingItems, totalOrders] =
    await Promise.all([
      users.countDocuments(),
      users.countDocuments({ role: "vendor" }),
      users.countDocuments({ role: "customer" }),
      menuItems.countDocuments(),
      menuItems.countDocuments({ status: "pending" }),
      orders.countDocuments(),
    ]);

  const [transactionStats] = await transactions
    .aggregate<{ count: number; total: number }>([
      { $match: { status: "succeeded" } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$amount" } } },
    ])
    .toArray();

  res.json({
    overview: {
      totalUsers,
      totalVendors,
      totalCustomers,
      totalItems,
      pendingItems,
      totalOrders,
      totalTransactions: transactionStats?.count ?? 0,
      totalRevenue: (transactionStats?.total ?? 0) / 100,
    },
  });
});

adminRouter.get("/users", async (req, res) => {
  const query = parse(usersQuerySchema, req.query);
  const filter: Filter<UserDocument> = {};

  if (query.role) {
    filter.role = query.role;
  }

  if (query.search) {
    const pattern = escapeRegex(query.search);
    filter.$or = [
      { name: { $regex: pattern, $options: "i" } },
      { email: { $regex: pattern, $options: "i" } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    users
      .find(filter)
      .project<UserDocument>({
        name: 1,
        email: 1,
        image: 1,
        role: 1,
        isBlocked: 1,
        businessName: 1,
        subscriptionPlan: 1,
        subscriptionExpiresAt: 1,
        createdAt: 1,
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    users.countDocuments(filter),
  ]);

  res.json({
    // Report the effective plan, so an expired Premium subscription is shown
    // as Free even though the stored flag is still `premium`.
    users: serialize(
      docs.map((doc) => ({
        ...doc,
        subscriptionPlan: isPremium(doc) ? "premium" : "free",
      })),
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  });
});

adminRouter.patch("/users/:id/block", async (req, res) => {
  const actor = requireUser(req);
  const id = parse(objectIdSchema, req.params.id);
  const input = parse(z.object({ isBlocked: z.boolean() }), req.body);

  if (id === actor.id) {
    throw new HttpError(400, "You cannot block your own account");
  }

  const target = await users.findOne({ _id: toObjectId(id) });

  if (!target) {
    throw new HttpError(404, "User not found");
  }

  if (target.role === "admin") {
    throw new HttpError(403, "Admin accounts cannot be blocked");
  }

  const now = new Date();

  await users.updateOne(
    { _id: target._id },
    { $set: { isBlocked: input.isBlocked, updatedAt: now } },
  );

  if (input.isBlocked && target.role === "vendor") {
    // A blocked vendor cannot fulfil orders, so stop their listings from
    // accepting new ones. They can reactivate items after being unblocked.
    await menuItems.updateMany(
      { vendorId: target._id, status: "approved" },
      { $set: { status: "inactive", updatedAt: now } },
    );
  }

  res.json({ id, isBlocked: input.isBlocked });
});

adminRouter.get("/menu", async (req, res) => {
  const query = parse(menuQuerySchema, req.query);
  const filter: Filter<MenuItemDocument> = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (query.search) {
    const pattern = escapeRegex(query.search);
    filter.$or = [
      { itemName: { $regex: pattern, $options: "i" } },
      { location: { $regex: pattern, $options: "i" } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    menuItems.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).toArray(),
    menuItems.countDocuments(filter),
  ]);

  const withVendors = await attachVendors(items);

  res.json({
    items: serialize(withVendors),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  });
});

adminRouter.patch("/menu/:id/status", async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const input = parse(
    z.object({ status: z.enum(["pending", "approved", "rejected", "inactive"]) }),
    req.body,
  );
  const itemId = toObjectId(id);

  const item = await menuItems.findOne({ _id: itemId });

  if (!item) {
    throw new HttpError(404, "Menu item not found");
  }

  if (input.status === "approved" && item.status !== "approved") {
    await assertCanActivateItem(item.vendorId);
  }

  const updated = await menuItems.findOneAndUpdate(
    { _id: itemId },
    { $set: { status: input.status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw new HttpError(404, "Menu item not found");
  }

  res.json({ item: serialize(updated) });
});

adminRouter.delete("/menu/:id", async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);

  const result = await menuItems.deleteOne({ _id: toObjectId(id) });

  if (result.deletedCount === 0) {
    throw new HttpError(404, "Menu item not found");
  }

  res.json({ deleted: true });
});

adminRouter.get("/transactions", async (req, res) => {
  const query = parse(paginationSchema, req.query);
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    transactions.find({}).sort({ createdAt: -1 }).skip(skip).limit(query.limit).toArray(),
    transactions.countDocuments({}),
  ]);

  const vendorMap = await vendorsByIds(docs.map((transaction) => transaction.vendorId));

  res.json({
    transactions: serialize(
      docs.map((transaction) => ({
        ...transaction,
        amount: transaction.amount / 100,
        vendor: vendorMap.get(transaction.vendorId.toHexString()) ?? null,
      })),
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  });
});
