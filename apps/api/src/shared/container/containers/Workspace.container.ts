import { container } from "tsyringe";
import { WORKSPACE_TOKENS } from "../tokens/Workspace.tokens";
import { WorkspaceRepository } from "../../../modules/Workspace/infrastructure/repositories/Workspace.repository";
import { WorkspaceMemberRepository } from "../../../modules/Workspace/infrastructure/repositories/WorkspaceMember.repository";
import { ListMyWorkspacesUseCase } from "../../../modules/Workspace/application/useCases/ListMyWorkspaces.useCase";
import { CreateWorkspaceUseCase } from "../../../modules/Workspace/application/useCases/CreateWorkspace.useCase";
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

  container.register(
    WORKSPACE_TOKENS.ListMyWorkspacesUseCase,
    ListMyWorkspacesUseCase,
  );
  container.register(
    WORKSPACE_TOKENS.CreateWorkspaceUseCase,
    CreateWorkspaceUseCase,
  );

  container.registerSingleton(
    WORKSPACE_TOKENS.WorkspaceController,
    WorkspaceController,
  );
}
