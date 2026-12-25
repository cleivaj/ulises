import { Router } from "express";
import authRoutes from "../../modules/Auth/presentation/routes/auth.routes";
import workspaceRoutes from "../../modules/Workspace/presentation/routes/workspace.routes";
import filesystemRoutes from "../../modules/Filesystem/presentation/routes/filesystem.routes";

const router = Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    message: null,
    payload: { status: "ok", service: "olimpo-api", timestamp: new Date().toISOString() },
  });
});

router.use("/auth", authRoutes);
router.use("/workspaces", workspaceRoutes);
router.use("/files", filesystemRoutes);

export default router;
