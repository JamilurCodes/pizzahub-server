import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDb, connectDb } from "./db/mongo.js";

async function main() {
  await connectDb();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`PizzaHub API listening on http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`\n${signal} received — shutting down`);

    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("Failed to start the PizzaHub API", error);
  process.exit(1);
});
