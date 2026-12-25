import { Router } from "express";
import authRoutes from "../../modules/Auth/presentation/routes/auth.routes";
import workspaceRoutes from "../../modules/Workspace/presentation/routes/workspace.routes";
import invitationRoutes from "../../modules/Workspace/presentation/routes/invitation.routes";
import filesystemRoutes from "../../modules/Filesystem/presentation/routes/filesystem.routes";
import publicShareRoutes from "../../modules/Filesystem/presentation/routes/publicShare.routes";

const router = Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    message: null,
    payload: { status: "ok", service: "olimpo-api", timestamp: new Date().toISOString() },
  });
});

router.use("/auth", authRoutes);
router.use("/workspaces", workspaceRoutes);
router.use("/invitations", invitationRoutes);
router.use("/files", filesystemRoutes);
router.use("/public/shares", publicShareRoutes);

export default router;
