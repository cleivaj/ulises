import { injectable } from "tsyringe";
import type { WorkspaceRole } from "@ulises/shared";
import { IWorkspaceRepository, WorkspaceWithRole } from "../../domain/repositories/IWorkspace.repository";
import { Workspace } from "../../domain/entities/Workspace.entity";
import { prisma } from "../../../../lib/prisma";
import { Workspace as PrismaWorkspace } from "../../../../generated/prisma";

@injectable()
export class WorkspaceRepository implements IWorkspaceRepository {
  async create(workspace: Workspace): Promise<Workspace> {
    const created = await prisma.workspace.create({
      data: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        ownerId: workspace.ownerId,
        quotaBytes: BigInt(workspace.quotaBytes),
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      },
    });
    return this.toDomain(created);
  }

  async update(workspace: Workspace): Promise<Workspace> {
    const updated = await prisma.workspace.update({
      where: { id: workspace.id },
      data: {
        name: workspace.name,
        quotaBytes: BigInt(workspace.quotaBytes),
        updatedAt: workspace.updatedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<Workspace | null> {
    const found = await prisma.workspace.findUnique({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async findBySlug(slug: string): Promise<Workspace | null> {
    const found = await prisma.workspace.findUnique({ where: { slug } });
    return found ? this.toDomain(found) : null;
  }

  async findAllByUser(userId: string): Promise<WorkspaceWithRole[]> {
    const memberships = await prisma.workspaceMember.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: { createdAt: "asc" },
    });
    return memberships.map((m) => ({
      workspace: this.toDomain(m.workspace),
      role: m.role as WorkspaceRole,
    }));
  }

  private toDomain(data: PrismaWorkspace): Workspace {
    return new Workspace(
      data.id,
      data.name,
      data.slug,
      data.ownerId,
      Number(data.quotaBytes),
      data.createdAt,
      data.updatedAt,
    );
  }
}
