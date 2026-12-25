import { inject, injectable } from "tsyringe";
import type { WorkspaceMemberDTO, WorkspaceRole } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
import {
  InsufficientRoleError,
  LastOwnerError,
  MemberNotFoundError,
} from "../../domain/errors/Workspace.errors";
import { canChangeRole, canManageMembers } from "../../domain/policies/workspace.policy";
import { toWorkspaceMemberResponse } from "../dtos/Workspace.dto";

export interface UpdateMemberRoleDTO {
  userId: string;
  role: WorkspaceRole;
}

@injectable()
export class UpdateMemberRoleUseCase {
  constructor(
    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,
  ) {}

  async execute(dto: UpdateMemberRoleDTO): Promise<WorkspaceMemberDTO> {
    const ctx = requireTenantContext();
    if (!canManageMembers(ctx.role)) throw new InsufficientRoleError();

    const target = await this.memberRepository.findByWorkspaceAndUser(
      ctx.workspaceId,
      dto.userId,
    );
    if (!target) throw new MemberNotFoundError();

    if (target.role === dto.role) {
      const members = await this.memberRepository.listByWorkspace(ctx.workspaceId);
      const found = members.find((m) => m.userId === dto.userId);
      if (!found) throw new MemberNotFoundError();
      return toWorkspaceMemberResponse(found);
    }

    if (!canChangeRole(ctx.role, target.role, dto.role)) {
      throw new InsufficientRoleError("You cannot change this member's role");
    }

    // Nunca deixar o workspace sem OWNER.
    if (target.role === "OWNER" && dto.role !== "OWNER") {
      const owners = await this.memberRepository.countByWorkspaceAndRole(
        ctx.workspaceId,
        "OWNER",
      );
      if (owners <= 1) throw new LastOwnerError();
    }

    await this.memberRepository.updateRole(ctx.workspaceId, dto.userId, dto.role);

    const members = await this.memberRepository.listByWorkspace(ctx.workspaceId);
    const updated = members.find((m) => m.userId === dto.userId);
    if (!updated) throw new MemberNotFoundError();
    return toWorkspaceMemberResponse(updated);
  }
}
