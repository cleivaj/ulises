import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../../shared/container/tokens";
import { BadRequestError } from "../../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../../domain/services/IStorage.service";
import { IZipService } from "../../../domain/services/IZip.service";
import { FileEntry } from "../../../domain/entities/FileEntry.entity";
import {
  EntryNotFoundError,
  NotAFolderError,
} from "../../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant } from "../../fileTree.helper";
import { buildFolderZip, FolderZipResult } from "../../folderZip.helper";
import { assertShareAccess, ResolveShareUseCase } from "./ResolveShare.useCase";

export interface GetPublicShareZipDTO {
  token: string;
  accessToken?: string;
  entryId?: string;
}

@injectable()
export class GetPublicShareZipUseCase {
  constructor(
    @inject(TOKENS.ResolveShareUseCase)
    private readonly resolveShare: ResolveShareUseCase,

    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,

    @inject(TOKENS.IZipService)
    private readonly zipService: IZipService,
  ) {}

  async execute(dto: GetPublicShareZipDTO): Promise<FolderZipResult> {
    const { share, entry } = await this.resolveShare.execute(dto.token);
    assertShareAccess(share.id, dto.accessToken);

    if (entry.isFile) {
      throw new BadRequestError("Only folder shares can be downloaded as ZIP");
    }

    let folder: FileEntry;

    if (dto.entryId && dto.entryId !== share.entryId) {
      const found = await this.fileRepository.findActiveById(dto.entryId);
      if (
        !found ||
        !(await isSelfOrDescendant(this.fileRepository, share.entryId, found.id))
      ) {
        throw new EntryNotFoundError("Folder not found in this share");
      }
      if (!found.isFolder) throw new NotAFolderError();
      folder = found;
    } else {
      folder = entry;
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
