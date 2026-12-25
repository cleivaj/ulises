import { inject, injectable } from "tsyringe";
import type { WorkspaceDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { hashToken } from "../../../Auth/domain/utils/tokenHash.util";
import { IWorkspaceRepository } from "../../domain/repositories/IWorkspace.repository";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
import { IInvitationRepository } from "../../domain/repositories/IInvitation.repository";
import { WorkspaceMember } from "../../domain/entities/WorkspaceMember.entity";
import {
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationInvalidError,
  InvitationNotFoundError,
  WorkspaceNotFoundError,
} from "../../domain/errors/Workspace.errors";
import { toWorkspaceResponse } from "../dtos/Workspace.dto";

export interface AcceptInvitationDTO {
  token: string;
  userId: string;
  userEmail: string;
}

@injectable()
export class AcceptInvitationUseCase {
  constructor(
    @inject(TOKENS.IInvitationRepository)
    private readonly invitationRepository: IInvitationRepository,

    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,

    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,
  ) {}

  async execute(dto: AcceptInvitationDTO): Promise<WorkspaceDTO> {
    const now = new Date();
    const invitation = await this.invitationRepository.findByTokenHash(
      hashToken(dto.token),
    );
    if (!invitation) throw new InvitationNotFoundError();

    const status = invitation.status(now);
    if (status === "EXPIRED") throw new InvitationExpiredError();
    if (status !== "PENDING") throw new InvitationInvalidError();

    if (invitation.email.toLowerCase() !== dto.userEmail.trim().toLowerCase()) {
      throw new InvitationEmailMismatchError();
    }

    const workspace = await this.workspaceRepository.findById(invitation.workspaceId);
    if (!workspace) throw new WorkspaceNotFoundError();

    // Se já pertence ao workspace, aceitar é idempotente (mantém o papel atual).
    const existing = await this.memberRepository.findByWorkspaceAndUser(
      workspace.id,
      dto.userId,
    );
    if (existing) {
      invitation.accept(dto.userId, now);
      await this.invitationRepository.update(invitation);
      return toWorkspaceResponse(workspace, existing.role);
    }

    await withTransaction(async () => {
      await this.memberRepository.add(
        new WorkspaceMember(workspace.id, dto.userId, invitation.role, now),
      );
      invitation.accept(dto.userId, now);
      await this.invitationRepository.update(invitation);
    });

    return toWorkspaceResponse(workspace, invitation.role);
  }
}
