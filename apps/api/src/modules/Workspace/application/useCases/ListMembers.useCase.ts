import { inject, injectable } from "tsyringe";
import type { WorkspaceMemberDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
import { toWorkspaceMemberResponse } from "../dtos/Workspace.dto";

@injectable()
export class ListMembersUseCase {
  constructor(
    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,
  ) {}

  async execute(): Promise<WorkspaceMemberDTO[]> {
    const ctx = requireTenantContext();
    const members = await this.memberRepository.listByWorkspace(ctx.workspaceId);
    return members.map(toWorkspaceMemberResponse);
  }
}
