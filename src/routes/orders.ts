import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { menuItems, orders, users } from "../db/mongo.js";
import { HttpError } from "../lib/http-error.js";
import { vendorsByIds } from "../lib/mappers.js";
import { requireUser } from "../lib/request-auth.js";
import { serialize } from "../lib/serialize.js";
import { objectIdSchema, parse, toObjectId } from "../lib/validation.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import type { OrderDocument } from "../types.js";

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

const createOrderSchema = z.object({
  itemId: objectIdSchema,
  deliveryDate: z.coerce
    .date()
    .refine((date) => date.getTime() > Date.now(), "Delivery date must be in the future"),
  deliveryAddress: z
    .string()
    .trim()
    .min(10, "Enter a full delivery address")
    .max(300),
  message: z.string().trim().max(500).optional(),
});

ordersRouter.post("/", requireRole("customer", "vendor"), async (req, res) => {
  const user = requireUser(req);
  const input = parse(createOrderSchema, req.body);

  const item = await menuItems.findOne({ _id: toObjectId(input.itemId) });

  if (!item) {
    throw new HttpError(404, "Menu item not found");
  }

  if (item.status !== "approved") {
    throw new HttpError(409, "This menu item is not available to order");
  }

  if (item.vendorId.toHexString() === user.id) {
    throw new HttpError(400, "You cannot order your own menu item");
  }

  const vendor = await users.findOne(
    { _id: item.vendorId },
    { projection: { isBlocked: 1 } },
  );

  if (!vendor) {
    throw new HttpError(404, "The restaurant for this item no longer exists");
  }

  if (vendor.isBlocked) {
    throw new HttpError(409, "This restaurant is not accepting orders right now");
  }

  const customerId = new ObjectId(user.id);

  // Compare whole delivery days, so the same item cannot be requested twice
  // for the same date just because the client sent a different time of day.
  const dayStart = new Date(input.deliveryDate);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  const duplicate = await orders.findOne({
    customerId,
    itemId: item._id,
    deliveryDate: { $gte: dayStart, $lt: dayEnd },
    status: { $in: ["pending", "accepted"] },
  });

  if (duplicate) {
    throw new HttpError(
      409,
      "You already have an active order for this item on that delivery date",
    );
  }

  const now = new Date();

  const order: OrderDocument = {
    _id: new ObjectId(),
    itemId: item._id,
    vendorId: item.vendorId,
    customerId,
    itemName: item.itemName,
    itemImage: item.images[0] ?? null,
    price: item.price,
    deliveryDate: input.deliveryDate,
    deliveryAddress: input.deliveryAddress,
    message: input.message ?? null,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  await orders.insertOne(order);

  res.status(201).json({ order: serialize(order) });
});

ordersRouter.get("/mine", requireRole("customer", "vendor"), async (req, res) => {
  const user = requireUser(req);

  const docs = await orders
    .find({ customerId: new ObjectId(user.id) })
    .sort({ createdAt: -1 })
    .toArray();

  const vendorMap = await vendorsByIds(docs.map((order) => order.vendorId));

  res.json({
    orders: serialize(
      docs.map((order) => ({
        ...order,
        vendor: vendorMap.get(order.vendorId.toHexString()) ?? null,
      })),
    ),
  });
});

ordersRouter.patch("/:id/cancel", requireRole("customer", "vendor"), async (req, res) => {
  const user = requireUser(req);
  const id = parse(objectIdSchema, req.params.id);
  const orderId = toObjectId(id);
  const customerId = new ObjectId(user.id);

  const existing = await orders.findOne({ _id: orderId, customerId });

  if (!existing) {
    throw new HttpError(404, "Order not found");
  }

  if (existing.status !== "pending") {
    throw new HttpError(409, "Only pending orders can be cancelled");
  }

  const cancelled = await orders.findOneAndUpdate(
    { _id: orderId, customerId, status: "pending" },
    { $set: { status: "cancelled", updatedAt: new Date() } },
    { returnDocument: "after" },
  );

  if (!cancelled) {
    throw new HttpError(409, "This order can no longer be cancelled");
  }

  res.json({ order: serialize(cancelled) });
});
