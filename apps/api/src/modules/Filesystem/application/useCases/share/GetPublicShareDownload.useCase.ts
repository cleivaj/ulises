import { inject, injectable } from "tsyringe";
import type { DownloadUrlDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { BadRequestError } from "../../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../../domain/repositories/IBlob.repository";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { IShareAccessLogRepository } from "../../../domain/repositories/IShareAccessLog.repository";
import { IStorageService } from "../../../domain/services/IStorage.service";
import { FileEntry } from "../../../domain/entities/FileEntry.entity";
import {
  EntryNotFoundError,
  NotAFileError,
  ShareDownloadDisabledError,
  ShareDownloadLimitReachedError,
} from "../../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant } from "../../fileTree.helper";
import { toDownloadUrlResponse } from "../../dtos/Filesystem.dto";
import { assertShareAccess, ResolveShareUseCase } from "./ResolveShare.useCase";
import { logShareAccess, ShareRequestContext } from "./shareAudit.helper";

export interface GetPublicShareDownloadDTO {
  token: string;
  accessToken?: string;
  entryId?: string;
  context?: ShareRequestContext;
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

    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,

    @inject(TOKENS.IShareAccessLogRepository)
    private readonly accessLogRepository: IShareAccessLogRepository,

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

    if (!share.allowDownload) throw new ShareDownloadDisabledError();
    if (share.maxDownloads !== null && share.downloadCount >= share.maxDownloads) {
      throw new ShareDownloadLimitReachedError();
    }

    // Incremento atómico: nunca deixa o contador passar o limite.
    const consumed = await this.shareRepository.tryConsumeDownload(
      share.id,
      share.maxDownloads,
    );
    if (!consumed) throw new ShareDownloadLimitReachedError();
    share.recordDownload();

    const presigned = await this.storage.createDownloadUrl(blob.storageKey, target.name);
    await logShareAccess(this.accessLogRepository, {
      share,
      action: "DOWNLOAD",
      entryId: target.id,
      context: dto.context,
    });

    return toDownloadUrlResponse(presigned.url, presigned.expiresIn, target);
  }
}
