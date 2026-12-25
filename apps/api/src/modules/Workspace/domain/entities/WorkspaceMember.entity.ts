import type { WorkspaceRole } from "@ulises/shared";

export class WorkspaceMember {
  private _role: WorkspaceRole;

  constructor(
    public readonly workspaceId: string,
    public readonly userId: string,
    role: WorkspaceRole,
    public readonly createdAt: Date,
  ) {
    this._role = role;
  }

  get role(): WorkspaceRole { return this._role; }

  public changeRole(role: WorkspaceRole): void {
    this._role = role;
  }
}
