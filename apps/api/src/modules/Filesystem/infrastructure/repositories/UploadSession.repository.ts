import { injectable } from "tsyringe";
import type { UploadMode, UploadStatus } from "@ulises/shared";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { UploadSession } from "../../domain/entities/UploadSession.entity";
import { prisma } from "../../../../lib/prisma";
import { UploadSession as PrismaUploadSession } from "../../../../generated/prisma";

@injectable()
export class UploadSessionRepository implements IUploadSessionRepository {
  async create(session: UploadSession): Promise<UploadSession> {
    const created = await prisma.uploadSession.create({
      data: {
        id: session.id,
        workspaceId: session.workspaceId,
        userId: session.userId,
        fileId: session.fileId,
        parentId: session.parentId,
        name: session.name,
        mimeType: session.mimeType,
        size: BigInt(session.size),
        storageKey: session.storageKey,
        status: session.status,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        completedAt: session.completedAt,
        uploadMode: session.uploadMode,
        multipartUploadId: session.multipartUploadId,
        partSize: session.partSize === null ? null : BigInt(session.partSize),
        totalParts: session.totalParts,
      },
    });
    return this.toDomain(created);
  }

  async update(session: UploadSession): Promise<UploadSession> {
    const updated = await prisma.uploadSession.update({
      where: { id: session.id },
      data: {
        status: session.status,
        completedAt: session.completedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<UploadSession | null> {
    const found = await prisma.uploadSession.findFirst({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async deleteExpiredPending(before: Date): Promise<number> {
    const result = await prisma.uploadSession.deleteMany({
      where: { status: "PENDING", expiresAt: { lt: before } },
    });
    return result.count;
  }

  private toDomain(data: PrismaUploadSession): UploadSession {
    return new UploadSession(
      data.id,
      data.workspaceId,
      data.userId,
      data.fileId,
      data.parentId,
      data.name,
      data.mimeType,
      Number(data.size),
      data.storageKey,
      data.status as UploadStatus,
      data.createdAt,
      data.expiresAt,
      data.completedAt,
      data.uploadMode as UploadMode,
      data.multipartUploadId,
      data.partSize === null ? null : Number(data.partSize),
      data.totalParts,
    );
  }
}
