# PizzaHub — Server

REST API for **PizzaHub**, a role-based pizza ordering and delivery platform. The Next.js client
lives in a separate repository; this service owns the business data (menu items, orders,
subscriptions), the Stripe webhook and the server-side authorization rules.

## Links

| Resource | URL |
| --- | --- |
| Live client | <https://pizzahub-six-client.vercel.app> |
| Live API | <https://pizzahub-server-six-pi.vercel.app> |
| Server repository | <https://github.com/JamilurCodes/pizzahub-server> |
| Client repository | <https://github.com/JamilurCodes/pizzahub-client> |

## Features

- **Public menu API** — approved items only, with search by name, category/location filters,
  price sorting and pagination, plus a featured feed that promotes Premium vendors.
- **Customer orders** — place orders against approved items, duplicate-order protection,
  cancel pending orders, view personal order history.
- **Vendor tools** — dashboard counters, menu CRUD with ownership checks, accept/reject pending
  orders, free-plan limit of three active items.
- **Admin tools** — platform statistics, user search/filter, block/unblock, menu moderation,
  read-only transaction history. Blocking a vendor also deactivates their approved listings so
  customers cannot order from a store that can no longer fulfil requests.
- **Stripe** — Premium subscription Checkout for vendors; Premium is activated only from a
  signature-verified, idempotent webhook event.
- **ImgBB** — server-side image uploads for menu items (the API key never reaches the browser).
- **JWT authorization** — every private route verifies a Better Auth JWT against its JWKS
  endpoint, then re-reads the user from MongoDB to enforce `role` and `isBlocked`.
- **Validation and errors** — Zod schemas on request bodies, `400/401/403/404/409` semantics and a
  single JSON error handler.

## Tech stack

| Package            | Why                                              |
| ------------------ | ------------------------------------------------ |
| `express` 5        | HTTP routing, native async error propagation     |
| `mongodb`          | Official driver; Better Auth owns the `user` data |
| `better-auth` (client) | Issues the JWTs this API verifies            |
| `jose`             | Remote JWKS verification of Better Auth tokens    |
| `zod`              | Request validation                               |
| `stripe`           | Checkout Sessions and webhook signatures         |
| `multer`           | In-memory multipart parsing for uploads          |
| `cors`, `dotenv`   | Cross-origin access and local configuration      |
| `typescript`, `tsx`| Type-safe build and dev reload                   |

## Getting started

```bash
npm install
cp .env.example .env      # fill in the values
npm run dev               # http://localhost:5000
```

Production:

```bash
npm run build
npm start
```

### Environment variables

| Name                     | Required | Purpose                                                        |
| ------------------------ | -------- | -------------------------------------------------------------- |
| `PORT`                   | no       | API port (default `5000`)                                      |
| `CLIENT_URL`             | no       | Allowed CORS origin (default `http://localhost:3000`)          |
| `MONGODB_URI`            | yes      | MongoDB connection string                                      |
| `DB_NAME`                | no       | Database name (default `pizzahub`)                             |
| `BETTER_AUTH_URL`        | yes      | Public URL of the Next.js app; JWTs are verified at `/api/auth/jwks` |
| `STRIPE_SECRET_KEY`      | no       | Enables vendor Checkout                                        |
| `STRIPE_WEBHOOK_SECRET`  | no       | Required to verify webhook events                              |
| `STRIPE_PREMIUM_AMOUNT`  | no       | Premium price in cents (default `1999`)                        |
| `STRIPE_CURRENCY`        | no       | ISO currency (default `usd`)                                   |
| `STRIPE_PREMIUM_DAYS`    | no       | Days added after a verified payment (default `30`)             |
| `IMGBB_API_KEY`          | no       | Enables menu image uploads                                     |

`.env` is git-ignored. Never commit real credentials.

`SEED_PASSWORD` and `SEED_ALLOW_PRODUCTION` are only read by `npm run seed`; the
running API ignores them.

### Demo data

`npm run seed` fills the database with a realistic marketplace and migrates menu
documents created before the current schema (a single `image` string, no vendor,
no status). It is safe to run more than once and only touches the demo accounts
listed below, so real users are never modified. Existing demo accounts are reused;
the script does not reset their passwords, so delete an account first if the
documented password no longer works.

Legacy menu rows are removed only after their content has been copied into a new
per-vendor document. Any legacy row that does not match a seed item is left
untouched, so the migration cannot silently discard unrelated data. Because the
seed rewrites demo documents, it refuses to run with `NODE_ENV=production` unless
`SEED_ALLOW_PRODUCTION=true` is set deliberately.

```bash
# The client must be running: the script signs the demo accounts up through
# Better Auth so passwords are hashed by the same code path as the UI.
$env:SEED_PASSWORD="PizzaHub123!"
npm run seed
```

| Role     | Email                            |
| -------- | -------------------------------- |
| Admin    | `admin@pizzahub.test`            |
| Vendor   | `crustandember@pizzahub.test`    |
| Vendor   | `slicestreet@pizzahub.test`      |
| Vendor   | `goldenslice@pizzahub.test`      |
| Customer | `customer@pizzahub.test`         |
| Customer | `customer2@pizzahub.test`        |

It creates 12 approved items (two per category), 2 pending items for the admin
queue, one rejected and one inactive item, 6 orders across every status and one
succeeded transaction. `Crust & Ember` is seeded as Premium so the premium badge
and the featured placement can be demonstrated without Stripe.

## API overview

| Method | Route                            | Access            |
| ------ | -------------------------------- | ----------------- |
| GET    | `/health`, `/api/health`         | public            |
| GET    | `/api/menu`                      | public            |
| GET    | `/api/menu/featured`             | public            |
| GET    | `/api/menu/:id`                  | public            |
| GET    | `/api/me`                        | authenticated     |
| POST   | `/api/orders`                    | customer, vendor  |
| GET    | `/api/orders/mine`               | customer, vendor  |
| PATCH  | `/api/orders/:id/cancel`         | owner             |
| GET    | `/api/vendor/overview`           | vendor            |
| GET    | `/api/vendor/menu`               | vendor            |
| POST   | `/api/vendor/menu`               | vendor            |
| PATCH  | `/api/vendor/menu/:id`           | owner vendor      |
| DELETE | `/api/vendor/menu/:id`           | owner vendor      |
| GET    | `/api/vendor/orders`             | vendor            |
| PATCH  | `/api/vendor/orders/:id/status`  | owner vendor      |
| GET    | `/api/subscriptions/status`      | vendor            |
| POST   | `/api/subscriptions/checkout`    | vendor            |
| POST   | `/api/uploads`                   | vendor, admin     |
| GET    | `/api/admin/overview`            | admin             |
| GET    | `/api/admin/users`               | admin             |
| PATCH  | `/api/admin/users/:id/block`     | admin             |
| PATCH  | `/api/admin/users/:id/role`      | admin             |
| GET    | `/api/admin/menu`                | admin             |
| PATCH  | `/api/admin/menu/:id/status`     | admin             |
| DELETE | `/api/admin/menu/:id`            | admin             |
| GET    | `/api/admin/transactions`        | admin             |
| POST   | `/api/stripe/webhook`            | Stripe signature  |

### Query parameters (challenge requirement)

`GET /api/menu` supports:

- `search` — case-insensitive match on the item name
- `category` — one of the six fixed categories
- `location` — case-insensitive match on the vendor area/city
- `sort` — `newest` (default), `price_asc`, `price_desc`
- `page`, `limit` — pagination (default 12, max 60 per page)

`GET /api/admin/users` supports `search`, `role`, `page`, `limit`.
`GET /api/admin/menu` supports `search`, `status`, `page`, `limit`.

## Authentication flow

1. The client signs in with Better Auth and calls `/api/auth/token` to receive a JWT.
2. Requests send `Authorization: Bearer <token>`.
3. `requireAuth` verifies the signature, issuer and audience against
   `${BETTER_AUTH_URL}/api/auth/jwks` using `jose`.
4. The middleware re-reads the user from MongoDB (never trusting the token's role), rejects
   missing users with `401` and blocked users with `403`.
5. `requireRole("admin")` (and friends) enforces the role matrix per route.
6. Ownership checks (vendor menu items, vendor orders, customer orders) run in the query filter,
   so a forged id returns `404`/`403` instead of touching another user's data.

## Admin account

Public sign-up can only create `customer` or `vendor` accounts. Promote an existing user from the
server:

```bash
npm run make-admin -- owner@example.com
```

Once at least one admin exists, further role changes can be made from the admin dashboard
(`/dashboard/admin/users` → "Change role"). That endpoint refuses to change the caller's own role,
to demote the last admin, or to change the role of a blocked account; demoting a vendor also moves
their approved and pending listings to `inactive` so no orphaned items stay on the storefront.

## Deployment (Vercel)

The API is deployed to Vercel as a single Express service. Vercel's zero-configuration Express
support mounts `src/app.ts` (the default export) as the function entrypoint, so no `api/`
wrapper is needed. `vercel.json` pins that entrypoint and rewrites every request to the service;
`src/index.ts` remains the local/standalone listener.

1. Link the repository once: `npx vercel link` (or import the repo at <https://vercel.com/new>).
2. Add these environment variables for Production (and Preview):

   | Variable | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | the Atlas connection string |
   | `DB_NAME` | `pizzahub` |
   | `BETTER_AUTH_URL` | deployed **client** origin, e.g. `https://pizzahub-six-client.vercel.app` |
   | `CLIENT_URL` | same client origin (CORS) |
   | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe keys (see below) |
   | `STRIPE_PREMIUM_AMOUNT`, `STRIPE_CURRENCY`, `STRIPE_PREMIUM_DAYS` | optional overrides |
   | `IMGBB_API_KEY` | enables `/api/uploads` |

3. Deploy: `npx vercel deploy --prod`.
4. Verify `https://<api-domain>/health` and `/api/health` return `{"status":"ok"}`.
5. `BETTER_AUTH_URL` and `CLIENT_URL` must be the deployed client origin. Until the client is
   live (and Deployment Protection is off for both projects), protected routes cannot verify
   JWTs — the API fetches `<BETTER_AUTH_URL>/api/auth/jwks` on demand.
6. Register the production Stripe webhook at `https://<api-domain>/api/stripe/webhook` and put its
   signing secret in `STRIPE_WEBHOOK_SECRET`; the value printed by `stripe listen` only verifies
   local CLI events.

`.vercelignore` keeps `.env` files out of CLI uploads; runtime secrets come from the Vercel
project settings. Push-to-deploy requires connecting the GitHub repository to the project
(`npx vercel git connect`); CLI deploys work without it.

## Deployment (Render)

`render.yaml` is a ready-to-use Blueprint for this repository.

1. Push the repository, then in Render choose **New → Blueprint** and select this repo.
2. The blueprint sets `NODE_ENV=production`, `NODE_VERSION` and the build/start commands. Every
   secret is marked `sync: false`, so Render prompts for it:
   `MONGODB_URI`, `BETTER_AUTH_URL` (the **client** origin), `CLIENT_URL` (also the client origin),
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `IMGBB_API_KEY`.
3. `GET /api/health` is the health check. The API validates its environment on boot and exits with
   a readable message when a required value is missing, so check the logs first if a deploy fails.
4. After the first deploy, add the production Stripe webhook at
   `https://<api-host>/api/stripe/webhook` and restart with the new `STRIPE_WEBHOOK_SECRET`.

The Express server must stay publicly reachable: it fetches the client's `/api/auth/jwks` endpoint
on every cold start to verify tokens.

## Stripe webhook

Install the CLI once (Windows):

```bash
winget install --id Stripe.StripeCli -e
# or download the Windows build from https://github.com/stripe/stripe-cli/releases
```

Set `STRIPE_API_KEY` to the same test secret key (`sk_test_...`) so the CLI can authenticate
without a browser login, then forward the four events this API handles. Recent CLI versions
require an explicit `--events` list:

```bash
stripe listen \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired \
  --forward-to localhost:5000/api/stripe/webhook
```

Store the `whsec_...` value printed by the CLI in `STRIPE_WEBHOOK_SECRET` and restart the API.
Without it the endpoint returns `503` and no payment can activate Premium. The CLI's signing
secret can change when the listener session changes, so update the value and restart if webhooks
start returning `400 Invalid Stripe signature`.

Confirm forwarding with a synthetic event (expect `200`; it has no PizzaHub metadata, so it will
not grant Premium):

```bash
stripe trigger checkout.session.completed
```

For a complete upgrade, run Checkout as a free vendor and pay with `4242 4242 4242 4242`. The
listener should log `checkout.session.completed [200]` and the vendor becomes Premium.

For production, use a live `sk_live_...` key and the endpoint's signing secret from the Stripe
dashboard, and register a publicly reachable URL such as
`https://<api-host>/api/stripe/webhook`. Set `CLIENT_URL` and `BETTER_AUTH_URL` to the deployed
origins as well.

Only `checkout.session.completed` / `checkout.session.async_payment_succeeded` with
`payment_status === "paid"` activate Premium. The unique index on `stripeSessionId` is the
idempotency key: the handler claims the session by writing `fulfilledAt`, then grants or extends
Premium, then marks the transaction `succeeded`. A replay or a second concurrent delivery cannot
extend the same subscription twice. If the database update fails after the claim, the claim is
released and the handler returns `500` so Stripe retries the event. Expired or failed sessions are
recorded as `failed` transactions and never grant Premium.

## Collections

- `user` — Better Auth users plus `role`, `isBlocked`, `businessName`, `subscriptionPlan`,
  `subscriptionExpiresAt`
- `menuItems` — vendor menu with `status` (`pending | approved | rejected | inactive`)
- `orders` — item snapshot, delivery details and `status`
  (`pending | accepted | rejected | cancelled`)
- `transactions` — Stripe session, amount, currency and `status`
  (`pending | succeeded | failed`)

## Scripts

| Script              | Purpose                        |
| ------------------- | ------------------------------ |
| `npm run dev`       | Watch mode with `tsx`          |
| `npm run build`     | Compile to `dist/`             |
| `npm start`         | Run the compiled server        |
| `npm run typecheck` | Type-check without emitting    |
| `npm run make-admin`| `-- <email>` promote a user to admin |
| `npm run seed`      | Seed demo data (client + `SEED_PASSWORD` required) |
