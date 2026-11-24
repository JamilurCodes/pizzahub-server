import { closeDb, connectDb, users } from "../db/mongo.js";
import { escapeRegex } from "../lib/validation.js";

/**
 * Admin accounts cannot be created through public sign-up. Register a normal
 * account first, then promote it from the server:
 *
 *   npm run make-admin -- owner@example.com
 */
async function main() {
  const email = process.argv[2]?.trim();

  if (!email) {
    console.error("Usage: npm run make-admin -- <email>");
    process.exit(1);
  }

  await connectDb();

  const user = await users.findOne({
    email: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
  });

  if (!user) {
    console.error(`No user found with email ${email}. Sign up first, then run this again.`);
    process.exit(1);
  }

  await users.updateOne(
    { _id: user._id },
    { $set: { role: "admin", isBlocked: false, updatedAt: new Date() } },
  );

  console.log(`Promoted ${email} to admin.`);
}

main()
  .catch((error) => {
    console.error("Failed to promote the user", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
