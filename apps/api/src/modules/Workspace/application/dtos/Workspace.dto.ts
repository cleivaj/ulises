import type { WorkspaceDTO, WorkspaceRole } from "@ulises/shared";
import { Workspace } from "../../domain/entities/Workspace.entity";

export function toWorkspaceResponse(workspace: Workspace, role: WorkspaceRole): WorkspaceDTO {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    role,
    createdAt: workspace.createdAt.toISOString(),
  };
}
