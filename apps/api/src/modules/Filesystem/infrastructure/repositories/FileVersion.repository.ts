import { injectable } from "tsyringe";
import {
  FileVersionWithBlob,
  IFileVersionRepository,
} from "../../domain/repositories/IFileVersion.repository";
import { FileVersion } from "../../domain/entities/FileVersion.entity";
import { Blob } from "../../domain/entities/Blob.entity";
import { prisma } from "../../../../lib/prisma";
import { FileVersion as PrismaFileVersion } from "../../../../generated/prisma";

@injectable()
export class FileVersionRepository implements IFileVersionRepository {
  async create(version: FileVersion): Promise<FileVersion> {
    const created = await prisma.fileVersion.create({
      data: {
        id: version.id,
        fileId: version.fileId,
        blobId: version.blobId,
        version: version.version,
        createdBy: version.createdBy,
        createdAt: version.createdAt,
      },
    });
    return this.toDomain(created);
  }

  async findByFileIdWithBlob(fileId: string): Promise<FileVersionWithBlob[]> {
    const rows = await prisma.fileVersion.findMany({
      where: { fileId },
      include: { blob: true },
      orderBy: { version: "desc" },
    });
    return rows.map((row) => ({
      version: this.toDomain(row),
      blob: new Blob(
        row.blob.id,
        row.blob.workspaceId,
        row.blob.sha256,
        Number(row.blob.size),
        row.blob.mimeType,
        row.blob.storageKey,
        row.blob.createdAt,
      ),
    }));
  }

  async findBlobIdsByFileIds(fileIds: string[]): Promise<string[]> {
    if (fileIds.length === 0) return [];
    const rows = await prisma.fileVersion.findMany({
      where: { fileId: { in: fileIds } },
      select: { blobId: true },
      distinct: ["blobId"],
    });
    return rows.map((r) => r.blobId);
  }

  private toDomain(data: PrismaFileVersion): FileVersion {
    return new FileVersion(
      data.id,
      data.fileId,
      data.blobId,
      data.version,
      data.createdBy,
      data.createdAt,
    );
  }
}
