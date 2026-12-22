import dotenv from "dotenv";
dotenv.config({ quiet: true });

import express from "express";
import cors from "cors";
import helmet from "helmet";
import adminRoutes from "./routes/admin.routes.js";
import bannerRoutes from "./routes/banner.routes.js";
import catalogRoutes from "./routes/catalog.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import telegramRoutes from "./routes/telegram.routes.js";
import uploadRoutes from "./routes/upload.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import { setupTelegramBot } from "./services/telegramSetup.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { burstLimiter } from "./middleware/rateLimit.js";

const app = express();

app.disable("x-powered-by");

// Behind a proxy (Render, Railway, Nginx, Cloudflare...) set TRUST_PROXY=1 so the
// rate limiter sees the real client IP instead of the proxy's IP.
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

app.use(helmet());

// CORS allowlist: ALLOWED_ORIGINS=https://my-miniapp.example.com,https://other.example.com
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "x-api-key"],
    // Lets the browser read these (the frontend waits Retry-After seconds after a 429).
    exposedHeaders: ["Retry-After", "RateLimit", "RateLimit-Policy"],
    maxAge: 600,
  }),
);

// Health check for Render / uptime pingers. Placed before the rate limiter so
// frequent pings never get blocked. Reveals nothing.
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Bot webhook (called by Telegram, authenticated by a secret header). Must come
// before the per-IP limiter because every update arrives from Telegram's servers.
app.use("/api/telegram", telegramRoutes);

// Rate limit before body parsing so floods are rejected cheaply.
app.use(burstLimiter);

app.use(express.json({ limit: "10kb" }));

app.use("/api/categories", categoryRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/banners", bannerRoutes);
app.use("/api", catalogRoutes);
app.use("/api", customerRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Not found" });
});

// Turns every thrown error into a safe JSON response (no stack traces or DB details).
app.use(errorHandler);

const port = Number(process.env.PORT) || 5000;
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
  void setupTelegramBot();
});
