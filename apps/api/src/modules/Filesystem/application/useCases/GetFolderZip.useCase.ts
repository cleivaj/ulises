import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { IZipService } from "../../domain/services/IZip.service";
import { EntryNotFoundError } from "../../domain/errors/Filesystem.errors";
import { buildFolderZip, FolderZipResult } from "../folderZip.helper";

export interface GetFolderZipDTO {
  id: string;
}

@injectable()
export class GetFolderZipUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,

    @inject(TOKENS.IZipService)
    private readonly zipService: IZipService,
  ) {}

  async execute(dto: GetFolderZipDTO): Promise<FolderZipResult> {
    requireTenantContext();

    const folder = await this.fileRepository.findActiveById(dto.id);
    if (!folder) throw new EntryNotFoundError();
    if (!folder.isFolder) {
      throw new BadRequestError("Only folders can be downloaded as ZIP");
    }

    return buildFolderZip(
      {
        fileRepository: this.fileRepository,
        blobRepository: this.blobRepository,
        storage: this.storage,
        zipService: this.zipService,
      },
      folder,
    );
  }
}
