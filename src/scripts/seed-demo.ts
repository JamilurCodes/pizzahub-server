import { ObjectId, type WithId } from "mongodb";
import { env } from "../config/env.js";
import { closeDb, connectDb, menuItems, orders, transactions, users } from "../db/mongo.js";
import type {
  MenuCategory,
  MenuItemDocument,
  MenuStatus,
  OrderDocument,
  OrderStatus,
  TransactionDocument,
  UserDocument,
} from "../types.js";

/**
 * Seeds a realistic demo marketplace and migrates the menu documents that were
 * created before the current schema existed (a single `image` string, no
 * vendor, no status, string ids). It is safe to run more than once:
 *
 *   $env:SEED_PASSWORD="PizzaHub123!"
 *   npm run seed
 *
 * Accounts are created through the running client so Better Auth owns password
 * hashing, then the script writes the business fields straight to MongoDB —
 * the same secure path as `npm run make-admin`. Only the demo accounts listed
 * below are touched; real users, their orders and their menu items are left
 * alone.
 *
 * The old menu rows are removed after their content has been copied into the
 * new per-vendor documents, so nothing that was in the database is lost.
 */

const PASSWORD =
  process.env.SEED_PASSWORD ?? (env.isProduction ? undefined : "PizzaHub123!");
const DEMO_ADDRESS = "12 Demo Street, Brooklyn, NY 11201";
const DEMO_TRANSACTION_ID = "seed_demo_premium_crust";

type AccountSeed = {
  name: string;
  email: string;
  role: "customer" | "vendor" | "admin";
  businessName?: string;
};

type LegacyItem = {
  _id: unknown;
  itemName?: string;
  category?: string;
  description?: string;
  price?: number;
  image?: string;
};

type ItemSeed = {
  itemName: string;
  category: MenuCategory;
  description: string;
  price: number;
  /** Matches a legacy row when present, so its real photo is reused. */
  fallbackImage: string;
  vendor: VendorKey;
  status: MenuStatus;
};

const accounts: AccountSeed[] = [
  { name: "PizzaHub Admin", email: "admin@pizzahub.test", role: "admin" },
  {
    name: "Crust & Ember",
    email: "crustandember@pizzahub.test",
    role: "vendor",
    businessName: "Crust & Ember",
  },
  {
    name: "Slice Street",
    email: "slicestreet@pizzahub.test",
    role: "vendor",
    businessName: "Slice Street",
  },
  {
    name: "Golden Slice",
    email: "goldenslice@pizzahub.test",
    role: "vendor",
    businessName: "Golden Slice",
  },
  { name: "Demo Customer", email: "customer@pizzahub.test", role: "customer" },
  { name: "Second Customer", email: "customer2@pizzahub.test", role: "customer" },
];

type VendorKey = "crust" | "slice" | "golden";

const vendorEmails: Record<VendorKey, string> = {
  crust: "crustandember@pizzahub.test",
  slice: "slicestreet@pizzahub.test",
  golden: "goldenslice@pizzahub.test",
};

const locations: Record<VendorKey, string> = {
  crust: "Crust & Ember, Brooklyn, NY",
  slice: "Slice Street, Queens, NY",
  golden: "Golden Slice, Manhattan, NY",
};

const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;

/**
 * All twelve rows that already exist in the database are kept and promoted to
 * `approved`, two per category. Crust & Ember is Premium and carries six of
 * them; the two free vendors carry three each, which is exactly the free-plan
 * limit. Four extra rows exercise the remaining states.
 */
const itemSeeds: ItemSeed[] = [
  {
    itemName: "Margherita",
    category: "Classic Pizzas",
    description:
      "San Marzano tomato, fior di latte and fresh basil on a slow-risen base.",
    price: 12.99,
    fallbackImage: unsplash("photo-1574071318508-1cdbab80d002"),
    vendor: "crust",
    status: "approved",
  },
  {
    itemName: "Garden Veggie",
    category: "Vegetarian Pizzas",
    description:
      "Roasted peppers, mushrooms, red onion, olives and basil pesto.",
    price: 13.49,
    fallbackImage: unsplash("photo-1513104890138-7c749659a591"),
    vendor: "crust",
    status: "approved",
  },
  {
    itemName: "Truffle Mushroom",
    category: "Vegetarian Pizzas",
    description: "Wild mushrooms, mozzarella, thyme and a truffle oil finish.",
    price: 16.99,
    fallbackImage: unsplash("photo-1594007654729-407eedc4be65"),
    vendor: "crust",
    status: "approved",
  },
  {
    itemName: "Prosciutto & Arugula",
    category: "Specialty / Gourmet Pizzas",
    description:
      "Prosciutto, arugula, shaved parmesan and a lemon-olive oil drizzle.",
    price: 18.99,
    fallbackImage: unsplash("photo-1574071318508-1cdbab80d002"),
    vendor: "crust",
    status: "approved",
  },
  {
    itemName: "Hot Honey Soppressata",
    category: "Specialty / Gourmet Pizzas",
    description: "Spicy soppressata, mozzarella and a hot honey finish.",
    price: 18.49,
    fallbackImage: unsplash("photo-1628840042765-356cda07504e"),
    vendor: "crust",
    status: "approved",
  },
  {
    itemName: "Tiramisu",
    category: "Beverages & Desserts",
    description: "Espresso-soaked sponge with mascarpone and cocoa.",
    price: 6.49,
    fallbackImage: unsplash("photo-1551024506-0bccd828d307"),
    vendor: "crust",
    status: "approved",
  },
  {
    itemName: "Meat Lovers Supreme",
    category: "Meat Lovers",
    description: "Pepperoni, sausage, bacon and smoked ham on a cheesy base.",
    price: 17.99,
    fallbackImage: unsplash("photo-1565299624946-b28f40a0ae38"),
    vendor: "slice",
    status: "approved",
  },
  {
    itemName: "Smoky BBQ Chicken",
    category: "Meat Lovers",
    description:
      "Grilled chicken, red onion, mozzarella and smoky barbecue sauce.",
    price: 16.49,
    fallbackImage: unsplash("photo-1571407970349-bc81e7e96d47"),
    vendor: "slice",
    status: "approved",
  },
  {
    itemName: "Loaded Fries",
    category: "Sides & Appetizers",
    description: "Crispy fries with cheese sauce, bacon and spring onion.",
    price: 7.99,
    fallbackImage: unsplash("photo-1541592106381-b31e9677c0e5"),
    vendor: "slice",
    status: "approved",
  },
  {
    itemName: "Pepperoni Classic",
    category: "Classic Pizzas",
    description: "Crisp-edged pepperoni, mozzarella and a bright tomato sauce.",
    price: 14.99,
    fallbackImage: unsplash("photo-1628840042765-356cda07504e"),
    vendor: "golden",
    status: "approved",
  },
  {
    itemName: "Garlic Knots",
    category: "Sides & Appetizers",
    description: "Oven-baked knots brushed with garlic butter and parmesan.",
    price: 6.99,
    fallbackImage: unsplash("photo-1541592106381-b31e9677c0e5"),
    vendor: "golden",
    status: "approved",
  },
  {
    itemName: "Craft Cola",
    category: "Beverages & Desserts",
    description: "A chilled craft cola to cut through the cheese.",
    price: 3.49,
    fallbackImage: unsplash("photo-1544145945-f90425340c7e"),
    vendor: "golden",
    status: "approved",
  },
  // Extras so the moderation queue and the hidden states are not empty.
  {
    itemName: "Spicy Diavola",
    category: "Specialty / Gourmet Pizzas",
    description: "Spicy salami, chilli flakes, mozzarella and tomato sauce.",
    price: 17.49,
    fallbackImage: unsplash("photo-1595854341625-f33ee10dbf94"),
    vendor: "crust",
    status: "pending",
  },
  {
    itemName: "Vegan Garden Deluxe",
    category: "Vegetarian Pizzas",
    description: "Vegan mozzarella, courgette, artichoke and sweet peppers.",
    price: 15.99,
    fallbackImage: unsplash("photo-1511689660979-10d2b1aec49a"),
    vendor: "slice",
    status: "pending",
  },
  {
    itemName: "Chocolate Lava Cake",
    category: "Beverages & Desserts",
    description: "Warm chocolate cake with a molten centre and vanilla cream.",
    price: 5.99,
    fallbackImage: unsplash("photo-1606313564200-e75d5e30476c"),
    vendor: "golden",
    status: "rejected",
  },
  {
    itemName: "Buffalo Wings",
    category: "Sides & Appetizers",
    description: "Oven-baked wings tossed in a tangy buffalo sauce.",
    price: 9.49,
    fallbackImage: unsplash("photo-1608039755401-742074f0548d"),
    vendor: "slice",
    status: "inactive",
  },
];

const orderSeeds: Array<{
  customer: "customer" | "customer2";
  itemName: string;
  status: OrderStatus;
  message: string | null;
  daysAhead: number;
}> = [
  {
    customer: "customer",
    itemName: "Margherita",
    status: "pending",
    message: "Extra basil, please.",
    daysAhead: 1,
  },
  {
    customer: "customer",
    itemName: "Meat Lovers Supreme",
    status: "accepted",
    message: "Leave at the door, thanks.",
    daysAhead: 2,
  },
  {
    customer: "customer",
    itemName: "Truffle Mushroom",
    status: "accepted",
    message: "Ring the bell twice.",
    daysAhead: 3,
  },
  {
    customer: "customer2",
    itemName: "Garlic Knots",
    status: "rejected",
    message: "Please deliver before 8pm.",
    daysAhead: 1,
  },
  {
    customer: "customer2",
    itemName: "Tiramisu",
    status: "cancelled",
    message: "Changed my mind.",
    daysAhead: 3,
  },
  {
    customer: "customer2",
    itemName: "Pepperoni Classic",
    status: "pending",
    message: null,
    daysAhead: 4,
  },
];

async function ensureAccount(seed: AccountSeed) {
  let user: WithId<UserDocument> | null = await users.findOne({
    email: seed.email,
  });

  if (!user) {
    const signUpRole = seed.role === "admin" ? "customer" : seed.role;
    const response = await fetch(`${env.CLIENT_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: env.CLIENT_URL,
      },
      body: JSON.stringify({
        name: seed.name,
        email: seed.email,
        password: PASSWORD,
        role: signUpRole,
        businessName: seed.businessName,
      }),
    });

    if (!response.ok) {
      throw new Error(
        `Sign-up failed for ${seed.email} (${response.status}): ${await response.text()}\n` +
          `Is the client running at ${env.CLIENT_URL}?`,
      );
    }

    user = await users.findOne({ email: seed.email });
  }

  if (!user) {
    throw new Error(`Account ${seed.email} was not created`);
  }

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        role: seed.role,
        isBlocked: false,
        businessName: seed.businessName ?? user.businessName ?? null,
        updatedAt: new Date(),
      },
    },
  );

  return user;
}

async function main() {
  // A production database may contain real orders and menu rows. The seed
  // rewrites demo documents, so require an explicit opt-in there.
  if (env.isProduction && process.env.SEED_ALLOW_PRODUCTION !== "true") {
    throw new Error(
      "Refusing to seed with NODE_ENV=production. " +
        "Set SEED_ALLOW_PRODUCTION=true only when you really mean to run the demo seed against this database.",
    );
  }

  if (!PASSWORD || PASSWORD.length < 6) {
    throw new Error(
      "Set SEED_PASSWORD (at least 6 characters) before running npm run seed.",
    );
  }

  await connectDb();

  const legacy = (await menuItems
    .find({ vendorId: { $exists: false } })
    .toArray()) as unknown as LegacyItem[];

  const legacyByName = new Map(
    legacy
      .filter((item): item is LegacyItem & { itemName: string } =>
        Boolean(item.itemName),
      )
      .map((item) => [item.itemName, item] as const),
  );

  if (legacy.length) {
    console.log(`Found ${legacy.length} legacy menu rows to migrate.`);
  }

  const accountDocs = new Map<string, WithId<UserDocument>>();
  for (const seed of accounts) {
    accountDocs.set(seed.email, await ensureAccount(seed));
  }

  const byEmail = (email: string) => {
    const doc = accountDocs.get(email);
    if (!doc) throw new Error(`Missing seeded account ${email}`);
    return doc;
  };

  const vendors: Record<VendorKey, WithId<UserDocument>> = {
    crust: byEmail(vendorEmails.crust),
    slice: byEmail(vendorEmails.slice),
    golden: byEmail(vendorEmails.golden),
  };

  // Premium is activated from the Stripe webhook in normal use. For the demo we
  // grant it directly so the premium badge and the unlimited plan can be shown
  // without a live Stripe account.
  await users.updateOne(
    { _id: vendors.crust._id },
    {
      $set: {
        subscriptionPlan: "premium",
        subscriptionExpiresAt: new Date(Date.now() + 30 * 86_400_000),
        updatedAt: new Date(),
      },
    },
  );

  const now = Date.now();
  const savedItems = new Map<string, WithId<MenuItemDocument>>();
  const migratedNames = new Set<string>();

  for (const [index, seed] of itemSeeds.entries()) {
    const legacyItem = legacyByName.get(seed.itemName);
    const vendor = vendors[seed.vendor];
    const createdAt = new Date(now - (itemSeeds.length - index) * 3_600_000);

    const result = await menuItems.findOneAndUpdate(
      { vendorId: vendor._id, itemName: seed.itemName },
      {
        $set: {
          description: legacyItem?.description ?? seed.description,
          price: legacyItem?.price ?? seed.price,
          category: (legacyItem?.category as MenuCategory | undefined) ?? seed.category,
          location: locations[seed.vendor],
          images: [legacyItem?.image ?? seed.fallbackImage],
          status: seed.status,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          _id: new ObjectId(),
          vendorId: vendor._id,
          itemName: seed.itemName,
          createdAt,
        },
      },
      { upsert: true, returnDocument: "after" },
    );

    if (!result) {
      throw new Error(`Could not upsert menu item ${seed.itemName}`);
    }

    if (legacyItem) {
      migratedNames.add(seed.itemName);
    }

    savedItems.set(seed.itemName, result);
  }

  // Only remove legacy rows whose content was copied into a new document.
  // Any legacy row that does not match a seed is left untouched instead of
  // being silently deleted.
  if (migratedNames.size) {
    const removed = await menuItems.deleteMany({
      vendorId: { $exists: false },
      itemName: { $in: [...migratedNames] },
    });

    console.log(`Migrated ${migratedNames.size} legacy menu rows (removed ${removed.deletedCount}).`);
  }

  const unmatched = legacy.filter(
    (item) => !item.itemName || !migratedNames.has(item.itemName),
  );

  if (unmatched.length) {
    console.warn(
      `Left ${unmatched.length} legacy menu row(s) untouched because they did not match a seed item.`,
    );
  }

  const itemByName = (name: string) => {
    const item = savedItems.get(name);
    if (!item) throw new Error(`Missing seeded item ${name}`);
    return item;
  };

  const customers = {
    customer: byEmail("customer@pizzahub.test"),
    customer2: byEmail("customer2@pizzahub.test"),
  } as const;

  await orders.deleteMany({
    customerId: { $in: [customers.customer._id, customers.customer2._id] },
    deliveryAddress: DEMO_ADDRESS,
  });

  const orderDocs: OrderDocument[] = orderSeeds.map((seed, index) => {
    const item = itemByName(seed.itemName);
    const seedItem = itemSeeds.find((entry) => entry.itemName === seed.itemName);
    if (!seedItem) throw new Error(`Missing seed for ${seed.itemName}`);

    return {
      _id: new ObjectId(),
      itemId: item._id,
      vendorId: vendors[seedItem.vendor]._id,
      customerId: customers[seed.customer]._id,
      itemName: item.itemName,
      itemImage: item.images[0] ?? null,
      price: item.price,
      deliveryDate: new Date(now + seed.daysAhead * 86_400_000),
      deliveryAddress: DEMO_ADDRESS,
      message: seed.message,
      status: seed.status,
      createdAt: new Date(now - (orderSeeds.length - index) * 7_200_000),
      updatedAt: new Date(now - index * 3_600_000),
    };
  });

  await orders.insertMany(orderDocs);

  // A single succeeded transaction so the admin finances view has data. Stripe
  // creates real rows with the same shape from the webhook.
  await transactions.deleteMany({ stripeSessionId: DEMO_TRANSACTION_ID });
  const premiumTransaction: TransactionDocument = {
    _id: new ObjectId(),
    vendorId: vendors.crust._id,
    plan: "premium",
    amount: 1999,
    currency: "usd",
    stripeSessionId: DEMO_TRANSACTION_ID,
    stripeSubscriptionId: null,
    status: "succeeded",
    createdAt: new Date(now - 86_400_000),
  };
  await transactions.insertOne(premiumTransaction);

  const counts = {
    approved: await menuItems.countDocuments({ status: "approved" }),
    pending: await menuItems.countDocuments({ status: "pending" }),
    rejected: await menuItems.countDocuments({ status: "rejected" }),
    inactive: await menuItems.countDocuments({ status: "inactive" }),
    orders: await orders.countDocuments({ deliveryAddress: DEMO_ADDRESS }),
    transactions: await transactions.countDocuments({
      stripeSessionId: DEMO_TRANSACTION_ID,
    }),
  };

  console.log("Seed complete.");
  console.log("  Admin:    admin@pizzahub.test");
  console.log("  Vendors:  crustandember / slicestreet / goldenslice @pizzahub.test");
  console.log("  Customer: customer@pizzahub.test, customer2@pizzahub.test");
  console.log("  Counts:  ", counts);
  console.log("  Password: the value of SEED_PASSWORD");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
