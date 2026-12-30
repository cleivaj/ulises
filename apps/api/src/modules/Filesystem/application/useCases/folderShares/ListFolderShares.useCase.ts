import { inject, injectable } from "tsyringe";
import type { FolderShareDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../../shared/context/tenant.context";
import { IWorkspaceMemberRepository } from "../../../../Workspace/domain/repositories/IWorkspaceMember.repository";
import { IFolderShareRepository } from "../../../domain/repositories/IFolderShare.repository";
import { FileAccessService } from "../../FileAccess.service";
import { NotAFolderError } from "../../../domain/errors/Filesystem.errors";

export interface ListFolderSharesDTO {
  entryId: string;
}

@injectable()
export class ListFolderSharesUseCase {
  constructor(
    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,

    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,
  ) {}

  async execute(dto: ListFolderSharesDTO): Promise<FolderShareDTO[]> {
    const ctx = requireTenantContext();
    const resolver = await this.accessService.resolver();
    const access = await resolver.requireActive(dto.entryId, "OWNER");
    if (!access.entry.isFolder) throw new NotAFolderError();

    const [shares, members] = await Promise.all([
      this.folderShareRepository.findByEntry(access.entry.id),
      this.memberRepository.listByWorkspace(ctx.workspaceId),
    ]);
    const membersById = new Map(members.map((member) => [member.userId, member]));
    return shares
      .map((share) => {
        const member = membersById.get(share.userId);
        if (!member) return null;
        return {
          userId: share.userId,
          name: member.name,
          email: member.email,
          role: share.role,
          sharedAt: share.createdAt.toISOString(),
        } satisfies FolderShareDTO;
      })
      .filter((item): item is FolderShareDTO => item !== null);
  }
}
