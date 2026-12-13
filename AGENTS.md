# AGENTS.md

PizzaHub REST API — Express 5 + official MongoDB driver + Zod, TypeScript ESM. The Next.js client (Better Auth UI) lives in a separate repo; this service only verifies its JWTs.

## Commands
- `npm run dev` — tsx watch on `http://localhost:5000`
- `npm run typecheck` — `tsc --noEmit`; the only automated check. There is no test runner, linter, formatter, or CI.
- `npm run build` then `npm start` — `npm start` runs `dist/`, not `src/`; rebuild after editing.
- `npm run make-admin -- <email>` — the `--` is required; the user must already exist.
- `npm run seed` — requires the Next.js client running at `CLIENT_URL` and `SEED_PASSWORD` (>=6 chars); it signs demo users up through Better Auth. It copies matching legacy `menuItems` rows (no `vendorId`) into per-vendor documents before deleting them and leaves unmatched legacy rows alone. It reuses existing accounts without resetting their passwords, and refuses to run with `NODE_ENV=production` unless `SEED_ALLOW_PRODUCTION=true`.

## Conventions
- NodeNext ESM: every relative import needs a `.js` extension (`../config/env.js`) even in `.ts` files.
- Env is Zod-validated at import time in `src/config/env.ts`; the server and every script crash without `MONGODB_URI` and `BETTER_AUTH_URL`. Add new variables to both `src/config/env.ts` and `.env.example`.
- `strict` + `noUncheckedIndexedAccess` are on: indexed reads are `T | undefined` (see `images[0] ?? null`).
- Express 5 forwards rejected async handlers to `errorHandler`; throw `HttpError` instead of adding try/catch. Register routers in `src/app.ts`, and keep the Stripe webhook before `express.json` because signature checks need the raw body.
- Auth is verification-only: `better-auth` is not a dependency. `requireAuth` verifies the JWT via remote JWKS (`${BETTER_AUTH_URL}/api/auth/jwks`), then re-reads the Mongo user for `role`/`isBlocked`. Never trust the token's role; scope ownership in the Mongo query filter.
- Wrap every Mongo document/array in `serialize()` before responding: ObjectId→hex string, Date→ISO, `_id`→`id`.
- Money units differ: `menuItems.price` is dollars; `transactions.amount` is cents (admin views divide by 100).
- Domain types/enums/limits live in `src/types.ts`. Premium = plan `premium` and not expired (`isPremium`); free vendors may have only 3 approved items (`assertCanActivateItem` guards vendor activation and admin approval).
- `src/db/mongo.ts` binds collections; `user` is owned by Better Auth — only add business fields. Use the vendor-summary helpers in `src/lib/mappers.ts`.
- ImgBB is server-side only (`IMGBB_API_KEY`); without it `POST /api/uploads` returns 503. Menu items require at least one image URL.

## Layout
`src/index.ts` connects Mongo and listens → `createApp()` in `src/app.ts` mounts routers from `src/routes/` → middleware in `src/middleware/`, shared helpers in `src/lib/`, types in `src/types.ts`.

## Stripe local webhooks
- Recent CLI versions require explicit events:
  `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired --forward-to localhost:5000/api/stripe/webhook`
- Authenticate non-interactively by setting `STRIPE_API_KEY` to the test secret key. Put the printed `whsec_...` in `STRIPE_WEBHOOK_SECRET` and restart. The CLI secret can change when the listener restarts; update it and restart the server on `400 Invalid Stripe signature`.
- `stripe trigger checkout.session.completed` only proves forwarding; it has no PizzaHub metadata and will not grant Premium. A real upgrade requires Checkout with test card `4242 4242 4242 4242`.
- The webhook claims a session exactly once by setting `transactions.fulfilledAt`; if the user update fails it releases the claim so Stripe's retry can finish the job. Never grant Premium without that claim.

## Verification
No automated tests exist. Before finishing, run `npm run typecheck` and `npm run build`, then smoke-test `/health` and the affected route. Never commit `.env`; `.env.example` documents the required variables.
