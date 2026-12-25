import { z } from "zod";
import {
  MAX_QUOTA_BYTES,
  MIN_QUOTA_BYTES,
  WORKSPACE_ROLES,
} from "@ulises/shared";

export const CreateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export const UpdateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  quotaBytes: z.number().int().min(MIN_QUOTA_BYTES).max(MAX_QUOTA_BYTES).optional(),
});

export const WorkspaceParamsSchema = z.object({
  workspaceId: z.string().uuid(),
});

export const MemberParamsSchema = z.object({
  workspaceId: z.string().uuid(),
  userId: z.string().uuid(),
});

export const InvitationIdParamsSchema = z.object({
  workspaceId: z.string().uuid(),
  id: z.string().uuid(),
});

export const UpdateMemberRoleSchema = z.object({
  role: z.enum(WORKSPACE_ROLES),
});

export const CreateInvitationSchema = z.object({
  email: z.email(),
  role: z.enum(WORKSPACE_ROLES).optional(),
});

export const InvitationTokenParamsSchema = z.object({
  token: z.string().min(16).max(200),
});
