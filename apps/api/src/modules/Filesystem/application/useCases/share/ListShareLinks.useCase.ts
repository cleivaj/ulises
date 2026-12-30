import { inject, injectable } from "tsyringe";
import type { ShareLinkDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { EntryNotFoundError } from "../../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../../FileAccess.service";
import { toShareLinkResponse } from "../../dtos/Filesystem.dto";

export interface ListShareLinksDTO {
  entryId: string;
}

@injectable()
export class ListShareLinksUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: ListShareLinksDTO): Promise<ShareLinkDTO[]> {
    requireTenantContext();

    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(dto.entryId, "EDITOR");

    const shares = await this.shareRepository.listByEntry(entry.id);
    return shares.map((share) => toShareLinkResponse(share, entry));
  }
}
