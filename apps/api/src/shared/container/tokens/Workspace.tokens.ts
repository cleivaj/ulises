export const WORKSPACE_TOKENS = {
  IWorkspaceRepository: Symbol.for("IWorkspaceRepository"),
  IWorkspaceMemberRepository: Symbol.for("IWorkspaceMemberRepository"),
  ListMyWorkspacesUseCase: Symbol.for("ListMyWorkspacesUseCase"),
  CreateWorkspaceUseCase: Symbol.for("CreateWorkspaceUseCase"),
  WorkspaceController: Symbol.for("WorkspaceController"),
} as const;
