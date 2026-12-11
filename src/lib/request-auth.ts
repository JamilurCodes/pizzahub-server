import type { Request } from "express";
import type { AuthUser } from "../types.js";
import { HttpError } from "./http-error.js";

/** What `requireAuth` attaches to a request once the JWT and Mongo user are verified. */
export type AuthState = {
  user: AuthUser;
  auth: { token: string };
};

/**
 * `Request` plus the auth fields, declared locally instead of augmenting the
 * global `Express.Request` interface. An ambient `.d.ts` augmentation only
 * applies while that file is part of the compiler program, and hosted build
 * systems are free to drop it: Vercel type-checks from an explicit file list
 * (its own temp tsconfig sets `files` and an empty `include`), so anything
 * reachable only through `include` — like `src/types/express.d.ts` used to be —
 * disappears and every `req.user` turns into TS2339.
 */
export type AuthedRequest = Request & Partial<AuthState>;

/** Attaches the verified identity so later handlers can read it. */
export function attachAuth(req: Request, state: AuthState): void {
  const authed = req as AuthedRequest;
  authed.user = state.user;
  authed.auth = state.auth;
}

/** Returns the attached auth state, or `undefined` when `requireAuth` has not run. */
export function getAuth(req: Request): AuthState | undefined {
  const authed = req as AuthedRequest;

  if (!authed.user || !authed.auth) {
    return undefined;
  }

  return { user: authed.user, auth: authed.auth };
}

/** Returns the authenticated user, or throws the same 401 `requireAuth` does. */
export function requireUser(req: Request): AuthUser {
  const state = getAuth(req);

  if (!state) {
    throw new HttpError(401, "Authentication required");
  }

  return state.user;
}
