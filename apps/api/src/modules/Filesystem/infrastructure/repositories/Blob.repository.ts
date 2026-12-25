import { injectable } from "tsyringe";
import type { ThumbnailStatus } from "@ulises/shared";
import {
  IBlobRepository,
  ThumbnailReadyInfo,
} from "../../domain/repositories/IBlob.repository";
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
        thumbnailStatus: blob.thumbnailStatus,
        thumbnailKey: blob.thumbnailKey,
        thumbnailMimeType: blob.thumbnailMimeType,
        thumbnailWidth: blob.thumbnailWidth,
        thumbnailHeight: blob.thumbnailHeight,
        thumbnailAttempts: blob.thumbnailAttempts,
        thumbnailError: blob.thumbnailError,
        thumbnailUpdatedAt:
          blob.thumbnailStatus === "PENDING" || blob.thumbnailStatus === "PROCESSING"
            ? new Date()
            : null,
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

  async ensureThumbnailPending(blobId: string): Promise<void> {
    await prisma.blob.updateMany({
      where: { id: blobId, thumbnailStatus: "NONE" },
      data: { thumbnailStatus: "PENDING", thumbnailUpdatedAt: new Date() },
    });
  }

  async claimThumbnailJobs(limit: number, staleBefore: Date): Promise<string[]> {
    const now = new Date();
    const candidates = await prisma.blob.findMany({
      where: {
        OR: [
          { thumbnailStatus: "PENDING" },
          {
            thumbnailStatus: "PROCESSING",
            thumbnailUpdatedAt: { lt: staleBefore },
          },
        ],
      },
      orderBy: { thumbnailUpdatedAt: "asc" },
      take: limit,
      select: { id: true, thumbnailStatus: true, thumbnailUpdatedAt: true },
    });

    const claimed: string[] = [];
    for (const candidate of candidates) {
      const result = await prisma.blob.updateMany({
        where: {
          id: candidate.id,
          thumbnailStatus: candidate.thumbnailStatus,
          thumbnailUpdatedAt: candidate.thumbnailUpdatedAt,
        },
        data: { thumbnailStatus: "PROCESSING", thumbnailUpdatedAt: now },
      });
      if (result.count === 1) claimed.push(candidate.id);
    }
    return claimed;
  }

  async markThumbnailReady(blobId: string, info: ThumbnailReadyInfo): Promise<void> {
    await prisma.blob.updateMany({
      where: { id: blobId, thumbnailStatus: "PROCESSING" },
      data: {
        thumbnailStatus: "READY",
        thumbnailKey: info.key,
        thumbnailMimeType: info.mimeType,
        thumbnailWidth: info.width,
        thumbnailHeight: info.height,
        thumbnailError: null,
        thumbnailUpdatedAt: new Date(),
      },
    });
  }

  async markThumbnailFailed(blobId: string, error: string, retryable: boolean): Promise<void> {
    await prisma.blob.updateMany({
      where: { id: blobId, thumbnailStatus: "PROCESSING" },
      data: {
        thumbnailStatus: retryable ? "PENDING" : "FAILED",
        thumbnailError: error,
        thumbnailAttempts: { increment: 1 },
        thumbnailUpdatedAt: new Date(),
      },
    });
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
      data.thumbnailStatus as ThumbnailStatus,
      data.thumbnailKey,
      data.thumbnailMimeType,
      data.thumbnailWidth,
      data.thumbnailHeight,
      data.thumbnailAttempts,
      data.thumbnailError,
    );
  }
}
