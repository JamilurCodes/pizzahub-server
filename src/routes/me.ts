import { Router } from "express";
import { requireUser } from "../lib/request-auth.js";
import { requireAuth } from "../middleware/auth.js";

export const meRouter = Router();

meRouter.get("/", requireAuth, (req, res) => {
  res.json({ user: requireUser(req) });
});
