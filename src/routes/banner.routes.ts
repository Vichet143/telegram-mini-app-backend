import { Router } from "express";
import { adminWrite } from "../middleware/guards.js";
import { validateBody, validateIds } from "../middleware/validate.js";
import { createBannerSchema, updateBannerSchema } from "../schemas/index.js";
import { BannerService } from "../services/banner.service.js";

// Mounted at /api/banners. Public reads, admin writes.
const router = Router();

router.get("/", async (_req, res) => {
  res.json({ success: true, data: await BannerService.list() });
});

router.post("/", ...adminWrite, validateBody(createBannerSchema), async (req, res) => {
  res.status(201).json({ success: true, data: await BannerService.create(req.body) });
});

router.patch("/:id", ...adminWrite, validateIds("id"), validateBody(updateBannerSchema), async (req, res) => {
  res.json({ success: true, data: await BannerService.update(String(req.params.id), req.body) });
});

router.delete("/:id", ...adminWrite, validateIds("id"), async (req, res) => {
  await BannerService.delete(String(req.params.id));
  res.status(204).end();
});

export default router;
