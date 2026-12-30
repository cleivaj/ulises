import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
import { IFolderShareRepository } from "../../../Filesystem/domain/repositories/IFolderShare.repository";
import {
  InsufficientRoleError,
  LastOwnerError,
  MemberNotFoundError,
} from "../../domain/errors/Workspace.errors";
import { canManageMembers, canRemoveMember } from "../../domain/policies/workspace.policy";

export interface RemoveMemberDTO {
  userId: string;
}

@injectable()
export class RemoveMemberUseCase {
  constructor(
    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,
  ) {}

  async execute(dto: RemoveMemberDTO): Promise<void> {
    const ctx = requireTenantContext();
    if (!canManageMembers(ctx.role)) throw new InsufficientRoleError();

    const target = await this.memberRepository.findByWorkspaceAndUser(
      ctx.workspaceId,
      dto.userId,
    );
    if (!target) throw new MemberNotFoundError();

    if (!canRemoveMember(ctx.role, target.role)) {
      throw new InsufficientRoleError("You cannot remove this member");
    }

    if (target.role === "OWNER") {
      const owners = await this.memberRepository.countByWorkspaceAndRole(
        ctx.workspaceId,
        "OWNER",
      );
      if (owners <= 1) throw new LastOwnerError("Cannot remove the last owner of the workspace");
    }

    await this.memberRepository.remove(ctx.workspaceId, dto.userId);
    await this.folderShareRepository.deleteByUser(dto.userId);
  }
}
