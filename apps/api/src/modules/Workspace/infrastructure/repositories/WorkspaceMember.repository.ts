import { injectable } from "tsyringe";
import type { WorkspaceRole } from "@ulises/shared";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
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

  private toDomain(data: PrismaWorkspaceMember): WorkspaceMember {
    return new WorkspaceMember(
      data.workspaceId,
      data.userId,
      data.role as WorkspaceRole,
      data.createdAt,
    );
  }
}
