import { ObjectId } from "mongodb";

/**
 * Converts Mongo documents into JSON-safe payloads: ObjectIds become hex
 * strings, dates become ISO strings and `_id` is exposed as `id`.
 */
export function serialize(value: unknown): unknown {
  if (value instanceof ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((entry) => serialize(entry));

  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(value)) {
      output[key === "_id" ? "id" : key] = serialize(entry);
    }

    return output;
  }

  return value;
}
