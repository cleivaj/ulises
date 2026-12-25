import { injectable } from "tsyringe";
import type { WorkspaceRole } from "@ulises/shared";
import {
  IInvitationRepository,
  InvitationWithInviterName,
} from "../../domain/repositories/IInvitation.repository";
import { Invitation } from "../../domain/entities/Invitation.entity";
import { prisma } from "../../../../lib/prisma";
import { WorkspaceInvitation as PrismaInvitation } from "../../../../generated/prisma";

@injectable()
export class InvitationRepository implements IInvitationRepository {
  async create(invitation: Invitation): Promise<Invitation> {
    const created = await prisma.workspaceInvitation.create({
      data: {
        id: invitation.id,
        workspaceId: invitation.workspaceId,
        email: invitation.email,
        role: invitation.role,
        tokenHash: invitation.tokenHash,
        invitedBy: invitation.invitedBy,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        acceptedBy: invitation.acceptedBy,
        revokedAt: invitation.revokedAt,
        createdAt: invitation.createdAt,
      },
    });
    return this.toDomain(created);
  }

  async update(invitation: Invitation): Promise<Invitation> {
    const updated = await prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: {
        acceptedAt: invitation.acceptedAt,
        acceptedBy: invitation.acceptedBy,
        revokedAt: invitation.revokedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<Invitation | null> {
    const found = await prisma.workspaceInvitation.findFirst({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const found = await prisma.workspaceInvitation.findUnique({ where: { tokenHash } });
    return found ? this.toDomain(found) : null;
  }

  async findOpenByWorkspace(workspaceId: string): Promise<InvitationWithInviterName[]> {
    const rows = await prisma.workspaceInvitation.findMany({
      where: { workspaceId, acceptedAt: null, revokedAt: null },
      include: { inviter: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => ({
      invitation: this.toDomain(row),
      inviterName: row.inviter.name,
    }));
  }

  async findPendingByWorkspaceAndEmail(
    workspaceId: string,
    email: string,
  ): Promise<Invitation[]> {
    const rows = await prisma.workspaceInvitation.findMany({
      where: { workspaceId, email, acceptedAt: null, revokedAt: null },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async findByIdWithInviter(id: string): Promise<InvitationWithInviterName | null> {
    const row = await prisma.workspaceInvitation.findFirst({
      where: { id },
      include: { inviter: { select: { name: true } } },
    });
    if (!row) return null;
    return { invitation: this.toDomain(row), inviterName: row.inviter.name };
  }

  private toDomain(data: PrismaInvitation): Invitation {
    return new Invitation(
      data.id,
      data.workspaceId,
      data.email,
      data.role as WorkspaceRole,
      data.tokenHash,
      data.invitedBy,
      data.expiresAt,
      data.acceptedAt,
      data.acceptedBy,
      data.revokedAt,
      data.createdAt,
    );
  }
}
