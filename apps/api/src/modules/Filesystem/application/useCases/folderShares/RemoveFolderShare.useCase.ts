import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../../shared/container/tokens";
import { IFolderShareRepository } from "../../../domain/repositories/IFolderShare.repository";
import { FileAccessService } from "../../FileAccess.service";
import { NotAFolderError } from "../../../domain/errors/Filesystem.errors";

export interface RemoveFolderShareDTO {
  entryId: string;
  userId: string;
}

@injectable()
export class RemoveFolderShareUseCase {
  constructor(
    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,
  ) {}

  async execute(dto: RemoveFolderShareDTO): Promise<void> {
    const resolver = await this.accessService.resolver();
    const access = await resolver.requireActive(dto.entryId, "OWNER");
    if (!access.entry.isFolder) throw new NotAFolderError();
    await this.folderShareRepository.deleteByEntryAndUser(access.entry.id, dto.userId);
  }
}
