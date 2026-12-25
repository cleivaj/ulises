import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IInvitationRepository } from "../../domain/repositories/IInvitation.repository";
import {
  InsufficientRoleError,
  InvitationInvalidError,
  InvitationNotFoundError,
} from "../../domain/errors/Workspace.errors";
import { canManageMembers } from "../../domain/policies/workspace.policy";

export interface RevokeInvitationDTO {
  invitationId: string;
}

@injectable()
export class RevokeInvitationUseCase {
  constructor(
    @inject(TOKENS.IInvitationRepository)
    private readonly invitationRepository: IInvitationRepository,
  ) {}

  async execute(dto: RevokeInvitationDTO): Promise<void> {
    const ctx = requireTenantContext();
    if (!canManageMembers(ctx.role)) throw new InsufficientRoleError();

    const invitation = await this.invitationRepository.findById(dto.invitationId);
    if (!invitation || invitation.workspaceId !== ctx.workspaceId) {
      throw new InvitationNotFoundError();
    }
    if (!invitation.isPending()) {
      throw new InvitationInvalidError("Only pending invitations can be revoked");
    }

    invitation.revoke(new Date());
    await this.invitationRepository.update(invitation);
  }
}
