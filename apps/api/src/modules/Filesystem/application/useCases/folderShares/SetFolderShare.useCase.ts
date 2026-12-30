import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import type { FolderShareDTO, FolderShareRole } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../../shared/errors/http.errors";
import { IWorkspaceMemberRepository } from "../../../../Workspace/domain/repositories/IWorkspaceMember.repository";
import { IFolderShareRepository } from "../../../domain/repositories/IFolderShare.repository";
import { FolderShare } from "../../../domain/entities/FolderShare.entity";
import { FileAccessService } from "../../FileAccess.service";
import { NotAFolderError } from "../../../domain/errors/Filesystem.errors";

export interface SetFolderShareDTO {
  entryId: string;
  userId: string;
  role: FolderShareRole;
}

@injectable()
export class SetFolderShareUseCase {
  constructor(
    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,

    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,
  ) {}

  async execute(dto: SetFolderShareDTO): Promise<FolderShareDTO> {
    const ctx = requireTenantContext();
    const resolver = await this.accessService.resolver();
    const access = await resolver.requireActive(dto.entryId, "OWNER");
    if (!access.entry.isFolder) throw new NotAFolderError();
    if (dto.userId === ctx.userId) {
      throw new BadRequestError("You already own this folder");
    }

    const member = await this.memberRepository.findByWorkspaceAndUser(
      ctx.workspaceId,
      dto.userId,
    );
    if (!member) {
      throw new BadRequestError("User is not a member of this workspace");
    }

    const now = new Date();
    const existing = await this.folderShareRepository.findByEntryAndUser(
      access.entry.id,
      dto.userId,
    );
    let share: FolderShare;
    if (existing) {
      existing.setRole(dto.role);
      share = await this.folderShareRepository.update(existing);
    } else {
      share = await this.folderShareRepository.create(
        new FolderShare(
          randomUUID(),
          ctx.workspaceId,
          access.entry.id,
          dto.userId,
          dto.role,
          now,
          now,
        ),
      );
    }

    const members = await this.memberRepository.listByWorkspace(ctx.workspaceId);
    const details = members.find((item) => item.userId === dto.userId);
    return {
      userId: share.userId,
      name: details?.name ?? "",
      email: details?.email ?? "",
      role: share.role,
      sharedAt: share.createdAt.toISOString(),
    };
  }
}
