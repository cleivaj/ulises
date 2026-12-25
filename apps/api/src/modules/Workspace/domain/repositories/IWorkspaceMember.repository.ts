import type { WorkspaceRole } from "@ulises/shared";
import { WorkspaceMember } from "../entities/WorkspaceMember.entity";

export interface WorkspaceMemberDetails {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: Date;
}

export interface IWorkspaceMemberRepository {
  add(member: WorkspaceMember): Promise<WorkspaceMember>;
  findByWorkspaceAndUser(workspaceId: string, userId: string): Promise<WorkspaceMember | null>;
  listByWorkspace(workspaceId: string): Promise<WorkspaceMemberDetails[]>;
  updateRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<WorkspaceMember>;
  remove(workspaceId: string, userId: string): Promise<void>;
  countByWorkspaceAndRole(workspaceId: string, role: WorkspaceRole): Promise<number>;
}
