import { injectable } from "tsyringe";
import type { ShareAccessAction } from "@ulises/shared";
import { IShareAccessLogRepository } from "../../domain/repositories/IShareAccessLog.repository";
import { ShareAccessLog } from "../../domain/entities/ShareAccessLog.entity";
import { prisma } from "../../../../lib/prisma";
import { ShareAccessLog as PrismaShareAccessLog } from "../../../../generated/prisma";

@injectable()
export class ShareAccessLogRepository implements IShareAccessLogRepository {
  async create(log: ShareAccessLog): Promise<ShareAccessLog> {
    const created = await prisma.shareAccessLog.create({
      data: {
        id: log.id,
        shareId: log.shareId,
        workspaceId: log.workspaceId,
        action: log.action,
        entryId: log.entryId,
        ipAddress: log.ipAddress,
        userAgent: log.userAgent,
        createdAt: log.createdAt,
      },
    });
    return this.toDomain(created);
  }

  async findByShareId(shareId: string, limit: number): Promise<ShareAccessLog[]> {
    const rows = await prisma.shareAccessLog.findMany({
      where: { shareId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((row) => this.toDomain(row));
  }

  async deleteOlderThan(cutoff: Date): Promise<number> {
    const result = await prisma.shareAccessLog.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  }

  private toDomain(data: PrismaShareAccessLog): ShareAccessLog {
    return new ShareAccessLog(
      data.id,
      data.shareId,
      data.workspaceId,
      data.action as ShareAccessAction,
      data.entryId,
      data.ipAddress,
      data.userAgent,
      data.createdAt,
    );
  }
}
