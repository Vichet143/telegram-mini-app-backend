import express, { Router } from "express";
import { adminWrite } from "../middleware/guards.js";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, UploadService } from "../services/upload.service.js";

// Mounted at /api/uploads. Admin only. The request body is the image file itself.
const router = Router();

router.post(
  "/",
  ...adminWrite, // checked before the body is read
  express.raw({ type: IMAGE_TYPES, limit: MAX_IMAGE_BYTES }),
  async (req, res) => {
    res.status(201).json({ success: true, data: { url: await UploadService.uploadImage(req.body) } });
  },
);

export default router;
