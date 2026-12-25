import { container } from "tsyringe";
import { WORKSPACE_TOKENS } from "../tokens/Workspace.tokens";
import { WorkspaceRepository } from "../../../modules/Workspace/infrastructure/repositories/Workspace.repository";
import { WorkspaceMemberRepository } from "../../../modules/Workspace/infrastructure/repositories/WorkspaceMember.repository";
import { InvitationRepository } from "../../../modules/Workspace/infrastructure/repositories/Invitation.repository";
import { ListMyWorkspacesUseCase } from "../../../modules/Workspace/application/useCases/ListMyWorkspaces.useCase";
import { CreateWorkspaceUseCase } from "../../../modules/Workspace/application/useCases/CreateWorkspace.useCase";
import { UpdateWorkspaceUseCase } from "../../../modules/Workspace/application/useCases/UpdateWorkspace.useCase";
import { ListMembersUseCase } from "../../../modules/Workspace/application/useCases/ListMembers.useCase";
import { UpdateMemberRoleUseCase } from "../../../modules/Workspace/application/useCases/UpdateMemberRole.useCase";
import { RemoveMemberUseCase } from "../../../modules/Workspace/application/useCases/RemoveMember.useCase";
import { InviteMemberUseCase } from "../../../modules/Workspace/application/useCases/InviteMember.useCase";
import { ListInvitationsUseCase } from "../../../modules/Workspace/application/useCases/ListInvitations.useCase";
import { RevokeInvitationUseCase } from "../../../modules/Workspace/application/useCases/RevokeInvitation.useCase";
import { PreviewInvitationUseCase } from "../../../modules/Workspace/application/useCases/PreviewInvitation.useCase";
import { AcceptInvitationUseCase } from "../../../modules/Workspace/application/useCases/AcceptInvitation.useCase";
import { WorkspaceController } from "../../../modules/Workspace/presentation/controllers/workspace.controller";

export function setupWorkspaceContainer(): void {
  container.registerSingleton(
    WORKSPACE_TOKENS.IWorkspaceRepository,
    WorkspaceRepository,
  );
  container.registerSingleton(
    WORKSPACE_TOKENS.IWorkspaceMemberRepository,
    WorkspaceMemberRepository,
  );
  container.registerSingleton(
    WORKSPACE_TOKENS.IInvitationRepository,
    InvitationRepository,
  );

  container.register(
    WORKSPACE_TOKENS.ListMyWorkspacesUseCase,
    ListMyWorkspacesUseCase,
  );
  container.register(
    WORKSPACE_TOKENS.CreateWorkspaceUseCase,
    CreateWorkspaceUseCase,
  );
  container.register(
    WORKSPACE_TOKENS.UpdateWorkspaceUseCase,
    UpdateWorkspaceUseCase,
  );
  container.register(WORKSPACE_TOKENS.ListMembersUseCase, ListMembersUseCase);
  container.register(
    WORKSPACE_TOKENS.UpdateMemberRoleUseCase,
    UpdateMemberRoleUseCase,
  );
  container.register(WORKSPACE_TOKENS.RemoveMemberUseCase, RemoveMemberUseCase);
  container.register(WORKSPACE_TOKENS.InviteMemberUseCase, InviteMemberUseCase);
  container.register(
    WORKSPACE_TOKENS.ListInvitationsUseCase,
    ListInvitationsUseCase,
  );
  container.register(
    WORKSPACE_TOKENS.RevokeInvitationUseCase,
    RevokeInvitationUseCase,
  );
  container.register(
    WORKSPACE_TOKENS.PreviewInvitationUseCase,
    PreviewInvitationUseCase,
  );
  container.register(
    WORKSPACE_TOKENS.AcceptInvitationUseCase,
    AcceptInvitationUseCase,
  );

  container.registerSingleton(
    WORKSPACE_TOKENS.WorkspaceController,
    WorkspaceController,
  );
}
