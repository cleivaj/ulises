import type {
  InvitationPreviewDTO,
  WorkspaceDTO,
  WorkspaceInvitationDTO,
  WorkspaceMemberDTO,
  WorkspaceRole,
} from "@ulises/shared";
import { Workspace } from "../../domain/entities/Workspace.entity";
import { Invitation } from "../../domain/entities/Invitation.entity";
import { WorkspaceMemberDetails } from "../../domain/repositories/IWorkspaceMember.repository";

export function toWorkspaceResponse(workspace: Workspace, role: WorkspaceRole): WorkspaceDTO {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    role,
    quotaBytes: workspace.quotaBytes,
    createdAt: workspace.createdAt.toISOString(),
  };
}

export function toWorkspaceMemberResponse(member: WorkspaceMemberDetails): WorkspaceMemberDTO {
  return {
    userId: member.userId,
    name: member.name,
    email: member.email,
    role: member.role,
    joinedAt: member.joinedAt.toISOString(),
  };
}

export function toInvitationResponse(
  invitation: Invitation,
  now: Date = new Date(),
): WorkspaceInvitationDTO {
  return {
    id: invitation.id,
    workspaceId: invitation.workspaceId,
    email: invitation.email,
    role: invitation.role,
    invitedBy: invitation.invitedBy,
    status: invitation.status(now),
    expiresAt: invitation.expiresAt.toISOString(),
    createdAt: invitation.createdAt.toISOString(),
  };
}

export function toInvitationPreviewResponse(
  invitation: Invitation,
  workspace: Workspace,
  inviterName: string,
  now: Date = new Date(),
): InvitationPreviewDTO {
  return {
    workspaceName: workspace.name,
    workspaceSlug: workspace.slug,
    email: invitation.email,
    role: invitation.role,
    inviterName,
    expiresAt: invitation.expiresAt.toISOString(),
    status: invitation.status(now),
  };
}
