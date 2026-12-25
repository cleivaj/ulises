import { inject, injectable } from "tsyringe";
import type { DownloadUrlDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { BadRequestError } from "../../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../../domain/services/IStorage.service";
import { FileEntry } from "../../../domain/entities/FileEntry.entity";
import {
  EntryNotFoundError,
  NotAFileError,
} from "../../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant } from "../../fileTree.helper";
import { toDownloadUrlResponse } from "../../dtos/Filesystem.dto";
import { assertShareAccess, ResolveShareUseCase } from "./ResolveShare.useCase";

export interface GetPublicShareDownloadDTO {
  token: string;
  accessToken?: string;
  entryId?: string;
}

@injectable()
export class GetPublicShareDownloadUseCase {
  constructor(
    @inject(TOKENS.ResolveShareUseCase)
    private readonly resolveShare: ResolveShareUseCase,

    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
  ) {}

  async execute(dto: GetPublicShareDownloadDTO): Promise<DownloadUrlDTO> {
    const { share, entry } = await this.resolveShare.execute(dto.token);
    assertShareAccess(share.id, dto.accessToken);

    let target: FileEntry;

    if (entry.isFile) {
      if (dto.entryId && dto.entryId !== share.entryId) {
        throw new EntryNotFoundError("File not found in this share");
      }
      target = entry;
    } else {
      if (!dto.entryId) throw new BadRequestError("entryId is required for folder shares");
      if (dto.entryId === share.entryId) throw new NotAFileError();
      const found = await this.fileRepository.findActiveById(dto.entryId);
      if (
        !found ||
        !(await isSelfOrDescendant(this.fileRepository, share.entryId, found.id))
      ) {
        throw new EntryNotFoundError("File not found in this share");
      }
      target = found;
    }

    if (!target.isFile) throw new NotAFileError();
    if (!target.blobId) throw new EntryNotFoundError("File content is missing");

    const blob = await this.blobRepository.findById(target.blobId);
    if (!blob) throw new EntryNotFoundError("File content is missing");

    const presigned = await this.storage.createDownloadUrl(blob.storageKey, target.name);
    return toDownloadUrlResponse(presigned.url, presigned.expiresIn, target);
  }
}
