import { inject, injectable } from "tsyringe";
import type { InvitationPreviewDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { hashToken } from "../../../Auth/domain/utils/tokenHash.util";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { IWorkspaceRepository } from "../../domain/repositories/IWorkspace.repository";
import { IInvitationRepository } from "../../domain/repositories/IInvitation.repository";
import {
  InvitationNotFoundError,
  WorkspaceNotFoundError,
} from "../../domain/errors/Workspace.errors";
import { toInvitationPreviewResponse } from "../dtos/Workspace.dto";

export interface PreviewInvitationDTO {
  token: string;
}

@injectable()
export class PreviewInvitationUseCase {
  constructor(
    @inject(TOKENS.IInvitationRepository)
    private readonly invitationRepository: IInvitationRepository,

    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,

    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,
  ) {}

  async execute(dto: PreviewInvitationDTO): Promise<InvitationPreviewDTO> {
    const invitation = await this.invitationRepository.findByTokenHash(
      hashToken(dto.token),
    );
    if (!invitation) throw new InvitationNotFoundError();

    const [workspace, inviter] = await Promise.all([
      this.workspaceRepository.findById(invitation.workspaceId),
      this.userRepository.findById(invitation.invitedBy),
    ]);
    if (!workspace) throw new WorkspaceNotFoundError();

    return toInvitationPreviewResponse(
      invitation,
      workspace,
      inviter?.name ?? "A workspace member",
    );
  }
}
