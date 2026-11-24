import { Router } from "express";
import type { Filter, Sort } from "mongodb";
import { z } from "zod";
import { menuItems } from "../db/mongo.js";
import { HttpError } from "../lib/http-error.js";
import { attachVendors, vendorsByIds } from "../lib/mappers.js";
import { serialize } from "../lib/serialize.js";
import {
  escapeRegex,
  objectIdSchema,
  paginationSchema,
  parse,
  toObjectId,
} from "../lib/validation.js";
import { MENU_CATEGORIES, type MenuItemDocument } from "../types.js";

export const menuRouter = Router();

const menuQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(80).optional(),
  category: z.enum(MENU_CATEGORIES).optional(),
  location: z.string().trim().max(80).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
});

const FEATURED_LIMIT = 6;

menuRouter.get("/", async (req, res) => {
  const query = parse(menuQuerySchema, req.query);

  const filter: Filter<MenuItemDocument> = { status: "approved" };

  if (query.category) {
    filter.category = query.category;
  }

  if (query.location) {
    filter.location = { $regex: escapeRegex(query.location), $options: "i" };
  }

  if (query.search) {
    filter.itemName = { $regex: escapeRegex(query.search), $options: "i" };
  }

  const sort: Sort =
    query.sort === "price_asc"
      ? { price: 1 }
      : query.sort === "price_desc"
        ? { price: -1 }
        : { createdAt: -1 };

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    menuItems.find(filter).sort(sort).skip(skip).limit(query.limit).toArray(),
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

menuRouter.get("/featured", async (_req, res) => {
  const items = await menuItems
    .find({ status: "approved" })
    .sort({ createdAt: -1 })
    .limit(48)
    .toArray();

  const withVendors = await attachVendors(items);

  // Premium vendors get featured placement on the homepage.
  withVendors.sort(
    (a, b) => Number(b.vendor?.premium ?? false) - Number(a.vendor?.premium ?? false),
  );

  res.json({ items: serialize(withVendors.slice(0, FEATURED_LIMIT)) });
});

menuRouter.get("/:id", async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);

  const item = await menuItems.findOne({
    _id: toObjectId(id),
    status: "approved",
  });

  if (!item) {
    throw new HttpError(404, "Menu item not found or is no longer available");
  }

  const vendorMap = await vendorsByIds([item.vendorId]);

  res.json({
    item: serialize({
      ...item,
      vendor: vendorMap.get(item.vendorId.toHexString()) ?? null,
    }),
  });
});
