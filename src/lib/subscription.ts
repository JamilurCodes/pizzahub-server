import { ObjectId } from "mongodb";
import { menuItems, users } from "../db/mongo.js";
import { HttpError } from "./http-error.js";
import { isPremium } from "./mappers.js";
import { FREE_ACTIVE_ITEM_LIMIT } from "../types.js";

/**
 * Free vendors can only publish three active items. The check runs whenever an
 * item would become visible to customers (vendor re-activation or admin
 * approval) so a vendor cannot bypass the plan by creating many pending items.
 */
export async function assertCanActivateItem(vendorId: ObjectId) {
  const vendor = await users.findOne({ _id: vendorId });

  if (!vendor) {
    throw new HttpError(404, "Vendor not found");
  }

  if (isPremium(vendor)) return;

  const activeItems = await menuItems.countDocuments({
    vendorId,
    status: "approved",
  });

  if (activeItems >= FREE_ACTIVE_ITEM_LIMIT) {
    throw new HttpError(
      403,
      `The free plan allows ${FREE_ACTIVE_ITEM_LIMIT} active menu items. Upgrade to Premium to publish more.`,
    );
  }
}
