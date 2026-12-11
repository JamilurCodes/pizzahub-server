import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { users } from "../db/mongo.js";
import { HttpError } from "../lib/http-error.js";
import { toAuthUser } from "../lib/mappers.js";
import { attachAuth, getAuth } from "../lib/request-auth.js";
import type { Role } from "../types.js";

/**
 * Better Auth signs its JWTs with a key pair it manages itself and publishes
 * the public keys at `${BETTER_AUTH_URL}/api/auth/jwks`. Verifying remotely
 * means the API never shares Better Auth's symmetric secret and key rotation
 * keeps working without a redeploy.
 */
const issuer = env.BETTER_AUTH_URL;
const jwks = createRemoteJWKSet(new URL(`${issuer}/api/auth/jwks`));

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;

    if (!header?.startsWith("Bearer ")) {
      throw new HttpError(401, "Authentication required");
    }

    const token = header.slice("Bearer ".length).trim();

    if (!token) {
      throw new HttpError(401, "Authentication required");
    }

    let subject: string | undefined;

    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: issuer,
      });

      subject = payload.sub;
    } catch {
      throw new HttpError(401, "Invalid or expired token");
    }

    if (!subject || !ObjectId.isValid(subject)) {
      throw new HttpError(401, "Invalid token subject");
    }

    const doc = await users.findOne({ _id: new ObjectId(subject) });

    if (!doc) {
      throw new HttpError(401, "User no longer exists");
    }

    if (doc.isBlocked) {
      throw new HttpError(403, "Your account has been blocked. Contact support for help.");
    }

    attachAuth(req, { user: toAuthUser(doc), auth: { token } });
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const state = getAuth(req);

    if (!state) {
      next(new HttpError(401, "Authentication required"));
      return;
    }

    if (!roles.includes(state.user.role)) {
      next(new HttpError(403, "You do not have access to this resource"));
      return;
    }

    next();
  };
}
