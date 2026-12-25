import type { WorkspaceRole } from "@ulises/shared";
import { Workspace } from "../entities/Workspace.entity";

export interface WorkspaceWithRole {
  workspace: Workspace;
  role: WorkspaceRole;
}

export interface IWorkspaceRepository {
  create(workspace: Workspace): Promise<Workspace>;
  update(workspace: Workspace): Promise<Workspace>;
  findById(id: string): Promise<Workspace | null>;
  findBySlug(slug: string): Promise<Workspace | null>;
  findAllByUser(userId: string): Promise<WorkspaceWithRole[]>;
}
