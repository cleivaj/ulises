import { injectable } from "tsyringe";
import type { WorkspaceRole } from "@ulises/shared";
import {
  IWorkspaceMemberRepository,
  WorkspaceMemberDetails,
} from "../../domain/repositories/IWorkspaceMember.repository";
import { WorkspaceMember } from "../../domain/entities/WorkspaceMember.entity";
import { prisma } from "../../../../lib/prisma";
import { WorkspaceMember as PrismaWorkspaceMember } from "../../../../generated/prisma";

@injectable()
export class WorkspaceMemberRepository implements IWorkspaceMemberRepository {
  async add(member: WorkspaceMember): Promise<WorkspaceMember> {
    const created = await prisma.workspaceMember.create({
      data: {
        workspaceId: member.workspaceId,
        userId: member.userId,
        role: member.role,
        createdAt: member.createdAt,
      },
    });
    return this.toDomain(created);
  }

  async findByWorkspaceAndUser(workspaceId: string, userId: string): Promise<WorkspaceMember | null> {
    const found = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    return found ? this.toDomain(found) : null;
  }

  async listByWorkspace(workspaceId: string): Promise<WorkspaceMemberDetails[]> {
    const rows = await prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => ({
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      role: row.role as WorkspaceRole,
      joinedAt: row.createdAt,
    }));
  }

  async updateRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<WorkspaceMember> {
    const updated = await prisma.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId } },
      data: { role },
    });
    return this.toDomain(updated);
  }

  async remove(workspaceId: string, userId: string): Promise<void> {
    await prisma.workspaceMember.delete({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
  }

  async countByWorkspaceAndRole(workspaceId: string, role: WorkspaceRole): Promise<number> {
    return prisma.workspaceMember.count({ where: { workspaceId, role } });
  }

  private toDomain(data: PrismaWorkspaceMember): WorkspaceMember {
    return new WorkspaceMember(
      data.workspaceId,
      data.userId,
      data.role as WorkspaceRole,
      data.createdAt,
    );
  }
}
