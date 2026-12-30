import { inject, injectable } from "tsyringe";
import type { FileVersionDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IFileVersionRepository } from "../../domain/repositories/IFileVersion.repository";
import { EntryNotFoundError, NotAFileError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { toFileVersionResponse } from "../dtos/Filesystem.dto";

export interface ListFileVersionsDTO {
  id: string;
}

@injectable()
export class ListFileVersionsUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IFileVersionRepository)
    private readonly versionRepository: IFileVersionRepository,
    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: ListFileVersionsDTO): Promise<FileVersionDTO[]> {
    requireTenantContext();

    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(dto.id, "VIEWER");
    if (!entry.isFile) throw new NotAFileError();

    const versions = await this.versionRepository.findByFileIdWithBlob(entry.id);
    return versions.map((v) => toFileVersionResponse(v.version, v.blob));
  }
}
