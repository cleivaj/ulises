import { Router } from "express";
import { getWorkspaceController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { requireWorkspace } from "../../../../shared/middleware/tenant.middleware";
import {
  validateBody,
  validateParams,
} from "../../../../shared/middleware/zod-validation.middleware";
import {
  CreateInvitationSchema,
  CreateWorkspaceSchema,
  InvitationIdParamsSchema,
  MemberParamsSchema,
  UpdateMemberRoleSchema,
  UpdateWorkspaceSchema,
  WorkspaceParamsSchema,
} from "../schemas/Workspace.schema";

const router = Router();
const controller = getWorkspaceController();

router.use(authenticate);

// Rotas sem workspace no path (listar os meus / criar novo).
router.get("/", controller.list);
router.post("/", validateBody(CreateWorkspaceSchema), controller.create);

// Definições e membros do workspace (contexto via :workspaceId).
router.patch(
  "/:workspaceId",
  validateParams(WorkspaceParamsSchema),
  requireWorkspace,
  validateBody(UpdateWorkspaceSchema),
  controller.update,
);

router.get(
  "/:workspaceId/members",
  validateParams(WorkspaceParamsSchema),
  requireWorkspace,
  controller.listMembers,
);
router.patch(
  "/:workspaceId/members/:userId",
  validateParams(MemberParamsSchema),
  requireWorkspace,
  validateBody(UpdateMemberRoleSchema),
  controller.updateMemberRole,
);
router.delete(
  "/:workspaceId/members/:userId",
  validateParams(MemberParamsSchema),
  requireWorkspace,
  controller.removeMember,
);

router.get(
  "/:workspaceId/invitations",
  validateParams(WorkspaceParamsSchema),
  requireWorkspace,
  controller.listInvitations,
);
router.post(
  "/:workspaceId/invitations",
  validateParams(WorkspaceParamsSchema),
  requireWorkspace,
  validateBody(CreateInvitationSchema),
  controller.invite,
);
router.delete(
  "/:workspaceId/invitations/:id",
  validateParams(InvitationIdParamsSchema),
  requireWorkspace,
  controller.revokeInvitation,
);

export default router;
