import { inject, injectable } from "tsyringe";
import type { DownloadUrlDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { EntryNotFoundError, NotAFileError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { toDownloadUrlResponse } from "../dtos/Filesystem.dto";

export interface GetDownloadUrlDTO {
  id: string;
}

@injectable()
export class GetDownloadUrlUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: GetDownloadUrlDTO): Promise<DownloadUrlDTO> {
    requireTenantContext();

    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(dto.id, "VIEWER");
    if (!entry.isFile) throw new NotAFileError();
    if (!entry.blobId) throw new EntryNotFoundError("File content is missing");

    const blob = await this.blobRepository.findById(entry.blobId);
    if (!blob) throw new EntryNotFoundError("File content is missing");

    const presigned = await this.storage.createDownloadUrl(blob.storageKey, entry.name);
    return toDownloadUrlResponse(presigned.url, presigned.expiresIn, entry);
  }
}
