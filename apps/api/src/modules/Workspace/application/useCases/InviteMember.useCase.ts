import { inject, injectable } from "tsyringe";
import { randomBytes, randomUUID } from "node:crypto";
import {
  INVITATION_TTL_DAYS,
  type WorkspaceInvitationDTO,
  type WorkspaceRole,
} from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { getFrontUrl } from "../../../../shared/utils/frontUrl.util";
import { hashToken } from "../../../Auth/domain/utils/tokenHash.util";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
import { IInvitationRepository } from "../../domain/repositories/IInvitation.repository";
import { Invitation } from "../../domain/entities/Invitation.entity";
import {
  AlreadyMemberError,
  InsufficientRoleError,
} from "../../domain/errors/Workspace.errors";
import { canAssignRole, canManageMembers } from "../../domain/policies/workspace.policy";
import { toInvitationResponse } from "../dtos/Workspace.dto";

export interface InviteMemberDTO {
  email: string;
  role?: WorkspaceRole;
}

@injectable()
export class InviteMemberUseCase {
  constructor(
    @inject(TOKENS.IInvitationRepository)
    private readonly invitationRepository: IInvitationRepository,

    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,

    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,
  ) {}

  async execute(dto: InviteMemberDTO): Promise<WorkspaceInvitationDTO> {
    const ctx = requireTenantContext();
    const role: WorkspaceRole = dto.role ?? "MEMBER";

    if (!canManageMembers(ctx.role) || !canAssignRole(ctx.role, role)) {
      throw new InsufficientRoleError("You cannot invite members with this role");
    }

    const email = dto.email.trim().toLowerCase();
    const now = new Date();

    const existingUser = await this.userRepository.findByEmail(email);
    if (existingUser) {
      const membership = await this.memberRepository.findByWorkspaceAndUser(
        ctx.workspaceId,
        existingUser.id,
      );
      if (membership) throw new AlreadyMemberError();
    }

    // Só um convite ativo por email em cada workspace: os anteriores são revogados.
    const previous = await this.invitationRepository.findPendingByWorkspaceAndEmail(
      ctx.workspaceId,
      email,
    );
    for (const inv of previous) {
      if (inv.isPending(now)) {
        inv.revoke(now);
        await this.invitationRepository.update(inv);
      }
    }

    const token = randomBytes(24).toString("base64url");
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
    const invitation = new Invitation(
      randomUUID(),
      ctx.workspaceId,
      email,
      role,
      hashToken(token),
      ctx.userId,
      expiresAt,
      null,
      null,
      null,
      now,
    );
    await this.invitationRepository.create(invitation);

    return {
      ...toInvitationResponse(invitation, now),
      token,
      url: `${getFrontUrl()}/invite/?token=${encodeURIComponent(token)}`,
    };
  }
}
