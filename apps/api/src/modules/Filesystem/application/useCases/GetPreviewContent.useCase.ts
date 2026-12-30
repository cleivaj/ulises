import { inject, injectable } from "tsyringe";
import type { Readable } from "node:stream";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { EntryNotFoundError, NotAFileError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";

export interface PreviewContent {
  stream: Readable;
  fileName: string;
  mimeType: string;
  size: number;
}

/** Conteúdo inline servido pela API (evita CORS do R2 em WebViews nativas). */
@injectable()
export class GetPreviewContentUseCase {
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

  async execute(id: string): Promise<PreviewContent> {
    requireTenantContext();
    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(id, "VIEWER");
    if (!entry.isFile) throw new NotAFileError();
    if (!entry.blobId) throw new EntryNotFoundError("File content is missing");
    const blob = await this.blobRepository.findById(entry.blobId);
    if (!blob) throw new EntryNotFoundError("File content is missing");
    const stream = await this.storage.getObjectStream(blob.storageKey);
    return {
      stream,
      fileName: entry.name,
      mimeType: entry.mimeType ?? "application/octet-stream",
      size: entry.size,
    };
  }
}
