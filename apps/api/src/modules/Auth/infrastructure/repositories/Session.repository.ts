import { injectable } from "tsyringe";
import { ISessionRepository } from "../../domain/repositories/ISession.repository";
import { Session } from "../../domain/entities/Session.entity";
import { prisma } from "../../../../lib/prisma";
import { Session as PrismaSession } from "../../../../generated/prisma";

@injectable()
export class SessionRepository implements ISessionRepository {
  async create(data: Session): Promise<Session> {
    const created = await prisma.session.create({
      data: {
        id: data.id,
        userId: data.userId,
        refreshToken: data.refreshTokenHash,
        isActive: data.isActive,
        expiresAt: data.expiresAt,
        createdAt: data.createdAt,
        lastUsedAt: data.lastUsedAt,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      },
    });
    return this.toDomain(created);
  }

  async update(data: Session): Promise<Session> {
    const updated = await prisma.session.update({
      where: { id: data.id },
      data: {
        refreshToken: data.refreshTokenHash,
        isActive: data.isActive,
        lastUsedAt: data.lastUsedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<Session | null> {
    const found = await prisma.session.findUnique({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async deactivateAllByUserId(userId: string): Promise<number> {
    const result = await prisma.session.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });
    return result.count;
  }

  private toDomain(data: PrismaSession): Session {
    return new Session(
      data.id,
      data.userId,
      data.refreshToken,
      data.isActive,
      data.expiresAt,
      data.createdAt,
      data.lastUsedAt,
      data.ipAddress ?? undefined,
      data.userAgent ?? undefined,
    );
  }
}
