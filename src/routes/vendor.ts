import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { menuItems, orders, users } from "../db/mongo.js";
import { HttpError } from "../lib/http-error.js";
import { isPremium } from "../lib/mappers.js";
import { requireUser } from "../lib/request-auth.js";
import { serialize } from "../lib/serialize.js";
import { assertCanActivateItem } from "../lib/subscription.js";
import {
  imageUrlSchema,
  objectIdSchema,
  parse,
  toObjectId,
} from "../lib/validation.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  FREE_ACTIVE_ITEM_LIMIT,
  MENU_CATEGORIES,
  type MenuItemDocument,
  type UserDocument,
} from "../types.js";

export const vendorRouter = Router();

vendorRouter.use(requireAuth, requireRole("vendor"));

const menuItemSchema = z.object({
  itemName: z.string().trim().min(2, "Item name is required").max(120),
  category: z.enum(MENU_CATEGORIES),
  description: z.string().trim().min(10, "Describe the item in at least 10 characters").max(1000),
  price: z.coerce.number().positive("Price must be greater than zero").max(100_000),
  location: z.string().trim().min(2, "Location is required").max(120),
  images: z
    .array(imageUrlSchema)
    .min(1, "Upload at least one image")
    .max(4),
});

const updateMenuItemSchema = menuItemSchema
  .partial()
  .extend({ status: z.enum(["approved", "inactive"]).optional() });

vendorRouter.get("/overview", async (req, res) => {
  const user = requireUser(req);
  const vendorId = new ObjectId(user.id);

  const [totalItems, activeItems, pendingOrders, acceptedOrders] = await Promise.all([
    menuItems.countDocuments({ vendorId }),
    menuItems.countDocuments({ vendorId, status: "approved" }),
    orders.countDocuments({ vendorId, status: "pending" }),
    orders.countDocuments({ vendorId, status: "accepted" }),
  ]);

  // `subscriptionPlan` keeps the last purchased plan, so an expired Premium
  // account must still be reported (and limited) as free.
  const premium = isPremium(user);

  res.json({
    overview: {
      totalItems,
      activeItems,
      pendingOrders,
      acceptedOrders,
      subscriptionPlan: premium ? "premium" : "free",
      subscriptionExpiresAt: user.subscriptionExpiresAt,
      activeItemLimit: premium ? null : FREE_ACTIVE_ITEM_LIMIT,
    },
  });
});

vendorRouter.get("/menu", async (req, res) => {
  const user = requireUser(req);

  const items = await menuItems
    .find({ vendorId: new ObjectId(user.id) })
    .sort({ createdAt: -1 })
    .toArray();

  res.json({ items: serialize(items) });
});

vendorRouter.post("/menu", async (req, res) => {
  const user = requireUser(req);
  const input = parse(menuItemSchema, req.body);
  const now = new Date();

  const item: MenuItemDocument = {
    _id: new ObjectId(),
    vendorId: new ObjectId(user.id),
    itemName: input.itemName,
    category: input.category,
    description: input.description,
    price: input.price,
    location: input.location,
    images: input.images,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  await menuItems.insertOne(item);

  res.status(201).json({ item: serialize(item) });
});

vendorRouter.patch("/menu/:id", async (req, res) => {
  const user = requireUser(req);
  const id = parse(objectIdSchema, req.params.id);
  const input = parse(updateMenuItemSchema, req.body);

  const item = await menuItems.findOne({
    _id: toObjectId(id),
    vendorId: new ObjectId(user.id),
  });

  if (!item) {
    throw new HttpError(404, "Menu item not found");
  }

  const update: Partial<MenuItemDocument> = { updatedAt: new Date() };
  let contentChanged = false;

  if (input.itemName !== undefined) {
    update.itemName = input.itemName;
    contentChanged = true;
  }
  if (input.category !== undefined) {
    update.category = input.category;
    contentChanged = true;
  }
  if (input.description !== undefined) {
    update.description = input.description;
    contentChanged = true;
  }
  if (input.price !== undefined) {
    update.price = input.price;
    contentChanged = true;
  }
  if (input.location !== undefined) {
    update.location = input.location;
    contentChanged = true;
  }
  if (input.images !== undefined) {
    update.images = input.images;
    contentChanged = true;
  }

  if (item.status === "pending" && input.status) {
    throw new HttpError(409, "This item is still waiting for admin review");
  }

  if (item.status === "rejected") {
    if (input.status) {
      throw new HttpError(409, "Rejected items cannot be re-activated directly");
    }

    // Editing a rejected item resubmits it for review.
    if (contentChanged) {
      update.status = "pending";
    }
  }

  if (item.status === "approved" || item.status === "inactive") {
    if (input.status && input.status !== item.status) {
      if (input.status === "approved") {
        await assertCanActivateItem(item.vendorId);
      }

      update.status = input.status;
    }
  }

  const updated = await menuItems.findOneAndUpdate(
    { _id: item._id, vendorId: item.vendorId },
    { $set: update },
    { returnDocument: "after" },
  );

  if (!updated) {
    throw new HttpError(404, "Menu item not found");
  }

  res.json({ item: serialize(updated) });
});

vendorRouter.delete("/menu/:id", async (req, res) => {
  const user = requireUser(req);
  const id = parse(objectIdSchema, req.params.id);

  const result = await menuItems.deleteOne({
    _id: toObjectId(id),
    vendorId: new ObjectId(user.id),
  });

  if (result.deletedCount === 0) {
    throw new HttpError(404, "Menu item not found");
  }

  res.json({ deleted: true });
});

vendorRouter.get("/orders", async (req, res) => {
  const user = requireUser(req);

  const docs = await orders
    .find({ vendorId: new ObjectId(user.id) })
    .sort({ createdAt: -1 })
    .toArray();

  const customerIds = [...new Set(docs.map((order) => order.customerId.toHexString()))].map(
    (id) => new ObjectId(id),
  );

  const customers = await users
    .find({ _id: { $in: customerIds } })
    .project<UserDocument>({ name: 1, email: 1, image: 1 })
    .toArray();

  const customerMap = new Map(
    customers.map((customer) => [
      customer._id.toHexString(),
      {
        id: customer._id.toHexString(),
        name: customer.name,
        email: customer.email,
        image: customer.image ?? null,
      },
    ]),
  );

  res.json({
    orders: serialize(
      docs.map((order) => ({
        ...order,
        customer: customerMap.get(order.customerId.toHexString()) ?? null,
      })),
    ),
  });
});

vendorRouter.patch("/orders/:id/status", async (req, res) => {
  const user = requireUser(req);
  const id = parse(objectIdSchema, req.params.id);
  const input = parse(z.object({ status: z.enum(["accepted", "rejected"]) }), req.body);
  const orderId = toObjectId(id);
  const vendorId = new ObjectId(user.id);

  const updated = await orders.findOneAndUpdate(
    { _id: orderId, vendorId, status: "pending" },
    { $set: { status: input.status, updatedAt: new Date() } },
    { returnDocument: "after" },
  );

  if (!updated) {
    const exists = await orders.findOne({ _id: orderId, vendorId });

    if (!exists) {
      throw new HttpError(404, "Order not found");
    }

    throw new HttpError(409, "Only pending orders can be accepted or rejected");
  }

  res.json({ order: serialize(updated) });
});
