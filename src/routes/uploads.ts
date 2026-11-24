import { Router } from "express";
import multer from "multer";
import { env } from "../config/env.js";
import { HttpError } from "../lib/http-error.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!file.mimetype.startsWith("image/")) {
      callback(new HttpError(400, "Only image files can be uploaded"));
      return;
    }

    callback(null, true);
  },
});

type ImgbbResponse = {
  success: boolean;
  data?: {
    url: string;
    display_url: string;
    delete_url: string;
    thumb: { url: string };
  };
  error?: { message: string };
};

export const uploadsRouter = Router();

uploadsRouter.post(
  "/",
  requireAuth,
  requireRole("vendor", "admin"),
  upload.single("image"),
  async (req, res) => {
    if (!env.IMGBB_API_KEY) {
      throw new HttpError(503, "Image uploads are not configured yet");
    }

    if (!req.file) {
      throw new HttpError(400, "Attach an image file in the 'image' field");
    }

    const form = new FormData();
    form.append("image", req.file.buffer.toString("base64"));
    form.append("name", `pizzahub-${Date.now()}`);

    const response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      { method: "POST", body: form },
    );

    const payload = (await response.json().catch(() => null)) as ImgbbResponse | null;

    if (!response.ok || !payload?.success || !payload.data) {
      throw new HttpError(502, payload?.error?.message ?? "Image upload failed");
    }

    res.status(201).json({
      url: payload.data.url,
      displayUrl: payload.data.display_url,
      thumb: payload.data.thumb.url,
      deleteUrl: payload.data.delete_url,
    });
  },
);
