import { Router } from "express";
import { getWorkspaceController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { validateParams } from "../../../../shared/middleware/zod-validation.middleware";
import { InvitationTokenParamsSchema } from "../schemas/Workspace.schema";

const router = Router();
const controller = getWorkspaceController();

// Pré-visualização pública do convite (mostrada antes do login/registo).
router.get(
  "/:token",
  validateParams(InvitationTokenParamsSchema),
  controller.previewInvitation,
);

// Aceitar exige sessão iniciada com o email convidado.
router.post(
  "/:token/accept",
  validateParams(InvitationTokenParamsSchema),
  authenticate,
  controller.acceptInvitation,
);

export default router;
