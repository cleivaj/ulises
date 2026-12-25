import { WorkspaceMember } from "../entities/WorkspaceMember.entity";

export interface IWorkspaceMemberRepository {
  add(member: WorkspaceMember): Promise<WorkspaceMember>;
  findByWorkspaceAndUser(workspaceId: string, userId: string): Promise<WorkspaceMember | null>;
}
