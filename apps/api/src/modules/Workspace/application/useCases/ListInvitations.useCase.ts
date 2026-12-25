import { inject, injectable } from "tsyringe";
import type { WorkspaceInvitationDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IInvitationRepository } from "../../domain/repositories/IInvitation.repository";
import { InsufficientRoleError } from "../../domain/errors/Workspace.errors";
import { canManageMembers } from "../../domain/policies/workspace.policy";
import { toInvitationResponse } from "../dtos/Workspace.dto";

@injectable()
export class ListInvitationsUseCase {
  constructor(
    @inject(TOKENS.IInvitationRepository)
    private readonly invitationRepository: IInvitationRepository,
  ) {}

  async execute(): Promise<WorkspaceInvitationDTO[]> {
    const ctx = requireTenantContext();
    if (!canManageMembers(ctx.role)) throw new InsufficientRoleError();

    const now = new Date();
    const open = await this.invitationRepository.findOpenByWorkspace(ctx.workspaceId);
    return open
      .map(({ invitation }) => toInvitationResponse(invitation, now))
      .filter((dto) => dto.status !== "ACCEPTED" && dto.status !== "REVOKED");
  }
}
