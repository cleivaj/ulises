import { Router } from "express";
import authRoutes from "../../modules/Auth/presentation/routes/auth.routes";
import workspaceRoutes from "../../modules/Workspace/presentation/routes/workspace.routes";
import invitationRoutes from "../../modules/Workspace/presentation/routes/invitation.routes";
import filesystemRoutes from "../../modules/Filesystem/presentation/routes/filesystem.routes";
import publicShareRoutes from "../../modules/Filesystem/presentation/routes/publicShare.routes";
import {
  getLatestAndroidApk,
  getLatestAndroidRelease,
  getLatestDesktopAppImageStream,
  getLatestDesktopRelease,
} from "../utils/githubRelease.util";
import { createRateLimiter } from "../middleware/rateLimit.middleware";

const router = Router();
const mobileLatestLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 240,
  name: "mobile-latest",
});

router.get("/health", (_req, res) => {
  res.status(200).json({
    message: null,
    payload: { status: "ok", service: "olimpo-api", timestamp: new Date().toISOString() },
  });
});

// Metadados públicos da última APK Android (a app nativa consulta ao arrancar
// para mostrar "Update available" quando há uma versão mais recente).
router.get("/mobile/latest", mobileLatestLimiter, async (_req, res, next) => {
  try {
    const payload = await getLatestAndroidRelease();
    res.status(200).json({ message: null, payload });
  } catch (error) {
    next(error);
  }
});

// Download direto da APK Android servida pelo próprio Express (sem GitHub
// login/redirect no browser do telemóvel). Cache em memória por build.
router.get("/mobile/apk", async (_req, res, next) => {
  try {
    const apk = await getLatestAndroidApk();
    res.setHeader("Content-Type", apk.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${apk.fileName}"`);
    res.setHeader("Content-Length", String(apk.data.length));
    res.setHeader("Cache-Control", "no-store");
    res.status(200).end(apk.data);
  } catch (error) {
    next(error);
  }
});

// Metadados públicos da app desktop (Tauri AppImage) e download direto via
// Express (sem passar pelo GitHub no telemóvel/PC do utilizador).
router.get("/desktop/latest", async (_req, res, next) => {
  try {
    const payload = await getLatestDesktopRelease();
    res.status(200).json({ message: null, payload });
  } catch (error) {
    next(error);
  }
});

router.get("/desktop/appimage", async (_req, res, next) => {
  try {
    const file = await getLatestDesktopAppImageStream();
    res.status(200);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
    if (file.contentLength) res.setHeader("Content-Length", file.contentLength);
    res.setHeader("Cache-Control", "no-store");
    file.stream.on("error", () => res.destroy());
    file.stream.pipe(res);
  } catch (error) {
    next(error);
  }
});

router.use("/auth", authRoutes);
router.use("/workspaces", workspaceRoutes);
router.use("/invitations", invitationRoutes);
router.use("/files", filesystemRoutes);
router.use("/public/shares", publicShareRoutes);

export default router;
