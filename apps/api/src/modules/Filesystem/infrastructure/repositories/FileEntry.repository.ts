import { injectable } from "tsyringe";
import type { FileKind } from "@ulises/shared";
import {
  IFileEntryRepository,
  SearchFilesQuery,
  SearchFilesResult,
} from "../../domain/repositories/IFileEntry.repository";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { prisma } from "../../../../lib/prisma";
import { FileEntry as PrismaFileEntry } from "../../../../generated/prisma";

@injectable()
export class FileEntryRepository implements IFileEntryRepository {
  async create(entry: FileEntry): Promise<FileEntry> {
    const created = await prisma.fileEntry.create({
      data: {
        id: entry.id,
        workspaceId: entry.workspaceId,
        parentId: entry.parentId,
        ownerId: entry.ownerId,
        name: entry.name,
        kind: entry.kind,
        mimeType: entry.mimeType,
        size: BigInt(entry.size),
        blobId: entry.blobId,
        version: entry.version,
        deletedAt: entry.deletedAt,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      },
    });
    return this.toDomain(created);
  }

  async update(entry: FileEntry): Promise<FileEntry> {
    const updated = await prisma.fileEntry.update({
      where: { id: entry.id },
      data: {
        parentId: entry.parentId,
        name: entry.name,
        mimeType: entry.mimeType,
        size: BigInt(entry.size),
        blobId: entry.blobId,
        version: entry.version,
        deletedAt: entry.deletedAt,
        ownerId: entry.ownerId,
        updatedAt: entry.updatedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<FileEntry | null> {
    const found = await prisma.fileEntry.findFirst({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async findActiveById(id: string): Promise<FileEntry | null> {
    const found = await prisma.fileEntry.findFirst({ where: { id, deletedAt: null } });
    return found ? this.toDomain(found) : null;
  }

  async findActiveChildren(parentId: string | null): Promise<FileEntry[]> {
    const rows = await prisma.fileEntry.findMany({
      where: { parentId, deletedAt: null },
      orderBy: { name: "asc" },
    });
    return rows.map((r) => this.toDomain(r));
  }

  async findActiveRootsByOwner(ownerId: string): Promise<FileEntry[]> {
    const rows = await prisma.fileEntry.findMany({
      where: { parentId: null, ownerId, deletedAt: null },
      orderBy: { name: "asc" },
    });
    return rows.map((r) => this.toDomain(r));
  }

  async findAllChildren(parentId: string | null): Promise<FileEntry[]> {
    const rows = await prisma.fileEntry.findMany({
      where: { parentId },
      orderBy: { name: "asc" },
    });
    return rows.map((r) => this.toDomain(r));
  }

  async findActiveSiblingByName(
    parentId: string | null,
    name: string,
    excludeId?: string,
  ): Promise<FileEntry | null> {
    const found = await prisma.fileEntry.findFirst({
      where: {
        parentId,
        name,
        deletedAt: null,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    return found ? this.toDomain(found) : null;
  }

  private searchWhere(params: Omit<SearchFilesQuery, "limit" | "offset">) {
    return {
      deletedAt: null,
      name: { contains: params.query, mode: "insensitive" as const },
      ...(params.kind ? { kind: params.kind } : {}),
      ...(params.mime
        ? { mimeType: { startsWith: params.mime, mode: "insensitive" as const } }
        : {}),
      ...(params.modifiedAfter || params.modifiedBefore
        ? {
            updatedAt: {
              ...(params.modifiedAfter ? { gte: params.modifiedAfter } : {}),
              ...(params.modifiedBefore ? { lte: params.modifiedBefore } : {}),
            },
          }
        : {}),
    };
  }

  private searchOrderBy(params: Pick<SearchFilesQuery, "sort" | "order">) {
    const sortField =
      params.sort === "name" ? "name" : params.sort === "size" ? "size" : "updatedAt";
    return [{ [sortField]: params.order }, { name: "asc" as const }];
  }

  async searchActive(params: SearchFilesQuery): Promise<SearchFilesResult> {
    const where = this.searchWhere(params);
    const orderBy = this.searchOrderBy(params);
    const [rows, total] = await Promise.all([
      prisma.fileEntry.findMany({
        where,
        orderBy,
        take: params.limit,
        skip: params.offset,
      }),
      prisma.fileEntry.count({ where }),
    ]);
    return { items: rows.map((r) => this.toDomain(r)), total };
  }

  async searchAllActive(
    params: Omit<SearchFilesQuery, "limit" | "offset">,
  ): Promise<FileEntry[]> {
    const rows = await prisma.fileEntry.findMany({
      where: this.searchWhere(params),
      orderBy: this.searchOrderBy(params),
    });
    return rows.map((r) => this.toDomain(r));
  }

  async findTrashRoots(): Promise<FileEntry[]> {
    const rows = await prisma.fileEntry.findMany({
      where: {
        deletedAt: { not: null },
        OR: [{ parentId: null }, { parent: { deletedAt: null } }],
      },
      orderBy: { deletedAt: "desc" },
    });
    return rows.map((r) => this.toDomain(r));
  }

  async updateManyDeletedAt(ids: string[], deletedAt: Date): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await prisma.fileEntry.updateMany({
      where: { id: { in: ids }, deletedAt: null },
      data: { deletedAt },
    });
    return result.count;
  }

  async restoreMany(ids: string[], trashedAt: Date): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await prisma.fileEntry.updateMany({
      where: { id: { in: ids }, deletedAt: trashedAt },
      data: { deletedAt: null },
    });
    return result.count;
  }

  async deleteManyByIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await prisma.fileEntry.deleteMany({
      where: { id: { in: ids } },
    });
    return result.count;
  }

  async sumFileSizes(): Promise<{ total: number; count: number }> {
    // Inclui ficheiros na lixeira: os blobs continuam no storage até ao
    // delete permanente, por isso também contam para a quota.
    const result = await prisma.fileEntry.aggregate({
      where: { kind: "FILE" },
      _sum: { size: true },
      _count: { _all: true },
    });
    return {
      total: Number(result._sum.size ?? 0),
      count: result._count._all,
    };
  }

  private toDomain(data: PrismaFileEntry): FileEntry {
    return new FileEntry(
      data.id,
      data.workspaceId,
      data.parentId,
      data.name,
      data.kind as FileKind,
      data.mimeType,
      Number(data.size),
      data.blobId,
      data.version,
      data.deletedAt,
      data.ownerId,
      data.createdAt,
      data.updatedAt,
    );
  }
}
