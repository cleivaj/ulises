import { injectable } from "tsyringe";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { Blob } from "../../domain/entities/Blob.entity";
import { prisma } from "../../../../lib/prisma";
import { Blob as PrismaBlob } from "../../../../generated/prisma";

@injectable()
export class BlobRepository implements IBlobRepository {
  async create(blob: Blob): Promise<Blob> {
    const created = await prisma.blob.create({
      data: {
        id: blob.id,
        workspaceId: blob.workspaceId,
        sha256: blob.sha256,
        size: BigInt(blob.size),
        mimeType: blob.mimeType,
        storageKey: blob.storageKey,
        createdAt: blob.createdAt,
      },
    });
    return this.toDomain(created);
  }

  async findById(id: string): Promise<Blob | null> {
    const found = await prisma.blob.findFirst({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async findBySha256(workspaceId: string, sha256: string): Promise<Blob | null> {
    const found = await prisma.blob.findUnique({
      where: { workspaceId_sha256: { workspaceId, sha256 } },
    });
    return found ? this.toDomain(found) : null;
  }

  async findUnreferencedByIds(ids: string[]): Promise<Blob[]> {
    if (ids.length === 0) return [];
    const rows = await prisma.blob.findMany({
      where: {
        id: { in: ids },
        files: { none: {} },
        versions: { none: {} },
      },
    });
    return rows.map((r) => this.toDomain(r));
  }

  async deleteByIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await prisma.blob.deleteMany({ where: { id: { in: ids } } });
    return result.count;
  }

  private toDomain(data: PrismaBlob): Blob {
    return new Blob(
      data.id,
      data.workspaceId,
      data.sha256,
      Number(data.size),
      data.mimeType,
      data.storageKey,
      data.createdAt,
    );
  }
}
