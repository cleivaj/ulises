import { injectable } from "tsyringe";
import { IShareLinkRepository } from "../../domain/repositories/IShareLink.repository";
import { ShareLink } from "../../domain/entities/ShareLink.entity";
import { prisma } from "../../../../lib/prisma";
import { ShareLink as PrismaShareLink } from "../../../../generated/prisma";

@injectable()
export class ShareLinkRepository implements IShareLinkRepository {
  async create(share: ShareLink): Promise<ShareLink> {
    const created = await prisma.shareLink.create({
      data: {
        id: share.id,
        workspaceId: share.workspaceId,
        entryId: share.entryId,
        tokenHash: share.tokenHash,
        passwordHash: share.passwordHash,
        createdBy: share.createdBy,
        expiresAt: share.expiresAt,
        revokedAt: share.revokedAt,
        accessCount: share.accessCount,
        lastAccessedAt: share.lastAccessedAt,
        createdAt: share.createdAt,
      },
    });
    return this.toDomain(created);
  }

  async update(share: ShareLink): Promise<ShareLink> {
    const updated = await prisma.shareLink.update({
      where: { id: share.id },
      data: {
        revokedAt: share.revokedAt,
        accessCount: share.accessCount,
        lastAccessedAt: share.lastAccessedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<ShareLink | null> {
    const found = await prisma.shareLink.findFirst({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async findByTokenHash(tokenHash: string): Promise<ShareLink | null> {
    const found = await prisma.shareLink.findUnique({ where: { tokenHash } });
    return found ? this.toDomain(found) : null;
  }

  async listByEntry(entryId: string): Promise<ShareLink[]> {
    const rows = await prisma.shareLink.findMany({
      where: { entryId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => this.toDomain(row));
  }

  private toDomain(data: PrismaShareLink): ShareLink {
    return new ShareLink(
      data.id,
      data.workspaceId,
      data.entryId,
      data.tokenHash,
      data.passwordHash,
      data.createdBy,
      data.expiresAt,
      data.revokedAt,
      data.accessCount,
      data.lastAccessedAt,
      data.createdAt,
    );
  }
}
