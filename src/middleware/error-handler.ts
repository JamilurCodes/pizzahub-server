import type { NextFunction, Request, Response } from "express";
import { MongoServerError } from "mongodb";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { HttpError } from "../lib/http-error.js";

export function notFound(req: Request, res: Response) {
  res.status(404).json({
    message: `No route matches ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (error instanceof HttpError) {
    res.status(error.status).json({
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      message: "Validation failed",
      details: error.issues.map((issue) => ({
        field: issue.path.join(".") || "request",
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof MulterError) {
    res.status(400).json({
      message:
        error.code === "LIMIT_FILE_SIZE"
          ? "The image is too large. The maximum upload size is 5 MB."
          : "The uploaded file could not be processed",
    });
    return;
  }

  if (error instanceof MongoServerError && error.code === 11000) {
    res.status(409).json({ message: "A record with that value already exists" });
    return;
  }

  // body-parser reports oversized JSON bodies as a 413 error.
  if (
    error &&
    typeof error === "object" &&
    "status" in error &&
    (error as { status?: unknown }).status === 413
  ) {
    res.status(413).json({ message: "The request body is too large" });
    return;
  }

  if (error instanceof SyntaxError && "body" in error) {
    res.status(400).json({ message: "Malformed JSON body" });
    return;
  }

  console.error("[api] Unhandled error", error);

  res.status(500).json({
    message: "Something went wrong. Please try again.",
    ...(env.isProduction ? {} : { debug: error instanceof Error ? error.message : String(error) }),
  });
}
