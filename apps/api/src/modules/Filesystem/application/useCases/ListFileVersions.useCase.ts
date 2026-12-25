import { inject, injectable } from "tsyringe";
import type { FileVersionDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IFileVersionRepository } from "../../domain/repositories/IFileVersion.repository";
import { EntryNotFoundError, NotAFileError } from "../../domain/errors/Filesystem.errors";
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
  ) {}

  async execute(dto: ListFileVersionsDTO): Promise<FileVersionDTO[]> {
    requireTenantContext();

    const entry = await this.fileRepository.findActiveById(dto.id);
    if (!entry) throw new EntryNotFoundError();
    if (!entry.isFile) throw new NotAFileError();

    const versions = await this.versionRepository.findByFileIdWithBlob(entry.id);
    return versions.map((v) => toFileVersionResponse(v.version, v.blob));
  }
}
