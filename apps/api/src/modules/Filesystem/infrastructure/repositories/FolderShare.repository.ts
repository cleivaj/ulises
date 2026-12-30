import { injectable } from "tsyringe";
import type { FolderShareRole } from "@ulises/shared";
import { IFolderShareRepository } from "../../domain/repositories/IFolderShare.repository";
import { FolderShare } from "../../domain/entities/FolderShare.entity";
import { prisma } from "../../../../lib/prisma";
import { FolderShare as PrismaFolderShare } from "../../../../generated/prisma";

@injectable()
export class FolderShareRepository implements IFolderShareRepository {
  async findByUser(userId: string): Promise<FolderShare[]> {
    const rows = await prisma.folderShare.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async findByEntry(entryId: string): Promise<FolderShare[]> {
    const rows = await prisma.folderShare.findMany({
      where: { entryId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async countByEntryIds(entryIds: string[]): Promise<Map<string, number>> {
    if (entryIds.length === 0) return new Map();
    const rows = await prisma.folderShare.groupBy({
      by: ["entryId"],
      where: { entryId: { in: entryIds } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.entryId, row._count._all]));
  }

  async findByEntryAndUser(entryId: string, userId: string): Promise<FolderShare | null> {
    const row = await prisma.folderShare.findFirst({
      where: { entryId, userId },
    });
    return row ? this.toDomain(row) : null;
  }

  async create(share: FolderShare): Promise<FolderShare> {
    const row = await prisma.folderShare.create({
      data: {
        id: share.id,
        workspaceId: share.workspaceId,
        entryId: share.entryId,
        userId: share.userId,
        role: share.role,
        createdAt: share.createdAt,
        updatedAt: share.updatedAt,
      },
    });
    return this.toDomain(row);
  }

  async update(share: FolderShare): Promise<FolderShare> {
    const row = await prisma.folderShare.update({
      where: { id: share.id },
      data: {
        role: share.role,
        updatedAt: share.updatedAt,
      },
    });
    return this.toDomain(row);
  }

  async deleteById(id: string): Promise<void> {
    await prisma.folderShare.deleteMany({ where: { id } });
  }

  async deleteByEntryAndUser(entryId: string, userId: string): Promise<void> {
    await prisma.folderShare.deleteMany({ where: { entryId, userId } });
  }

  async deleteByUser(userId: string): Promise<number> {
    const result = await prisma.folderShare.deleteMany({ where: { userId } });
    return result.count;
  }

  private toDomain(data: PrismaFolderShare): FolderShare {
    return new FolderShare(
      data.id,
      data.workspaceId,
      data.entryId,
      data.userId,
      data.role as FolderShareRole,
      data.createdAt,
      data.updatedAt,
    );
  }
}
