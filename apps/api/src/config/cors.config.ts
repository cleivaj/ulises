import cors from "cors";

// origin: true de propósito — a web vai por FRONT_URL, mas o wrapper Capacitor
// (Android/iOS) usa origens próprias (capacitor://localhost, http://localhost).
export const corsMiddleware = cors({
  origin: true,
  methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Cache-Control",
    "Accept",
    "Origin",
    "X-Workspace-Id",
    "X-Share-Token",
  ],
  exposedHeaders: [
    "Content-Disposition",
    "Retry-After",
    "RateLimit-Limit",
    "RateLimit-Remaining",
    "RateLimit-Reset",
  ],
  credentials: true,
});
