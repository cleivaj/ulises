import type { FolderShareRole } from "@ulises/shared";

export class FolderShare {
  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    public readonly entryId: string,
    public readonly userId: string,
    private _role: FolderShareRole,
    public readonly createdAt: Date,
    private _updatedAt: Date,
  ) {}

  get role(): FolderShareRole { return this._role; }
  get updatedAt(): Date { return this._updatedAt; }

  public setRole(role: FolderShareRole): void {
    this._role = role;
    this._updatedAt = new Date();
  }
}
