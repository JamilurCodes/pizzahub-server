import { ObjectId } from "mongodb";
import { z } from "zod";
import { HttpError } from "./http-error.js";

export const objectIdSchema = z
  .string()
  .trim()
  .refine((value) => ObjectId.isValid(value), "Invalid id");

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw new HttpError(
      400,
      "Validation failed",
      result.error.issues.map((issue) => ({
        field: issue.path.join(".") || "request",
        message: issue.message,
      })),
    );
  }

  return result.data;
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function toObjectId(value: string) {
  return new ObjectId(value);
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(12),
});
