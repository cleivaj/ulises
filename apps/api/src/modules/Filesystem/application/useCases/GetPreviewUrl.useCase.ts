import { inject, injectable } from "tsyringe";
import type { PreviewUrlDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { EntryNotFoundError, NotAFileError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { toPreviewUrlResponse } from "../dtos/Filesystem.dto";

export interface GetPreviewUrlDTO {
  id: string;
}

@injectable()
export class GetPreviewUrlUseCase {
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

  async execute(dto: GetPreviewUrlDTO): Promise<PreviewUrlDTO> {
    requireTenantContext();

    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(dto.id, "VIEWER");
    if (!entry.isFile) throw new NotAFileError();
    if (!entry.blobId) throw new EntryNotFoundError("File content is missing");

    const blob = await this.blobRepository.findById(entry.blobId);
    if (!blob) throw new EntryNotFoundError("File content is missing");

    // inline: o browser mostra (imagem/PDF/vídeo/áudio/texto) em vez de descarregar.
    const presigned = await this.storage.createPreviewUrl(blob.storageKey, entry.name);
    return toPreviewUrlResponse(presigned.url, presigned.expiresIn, entry);
  }
}
