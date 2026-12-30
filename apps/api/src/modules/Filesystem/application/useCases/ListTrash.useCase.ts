import { inject, injectable } from "tsyringe";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { FileAccessService } from "../FileAccess.service";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

@injectable()
export class ListTrashUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(): Promise<FileEntryDTO[]> {
    const entries = await this.fileRepository.findTrashRoots();
    const resolver = await this.accessService.resolver();
    const visible: FileEntryDTO[] = [];
    for (const entry of entries) {
      const access = await resolver.resolve(entry);
      if (!access) continue;
      visible.push(toFileEntryResponse(entry, { accessRole: access.role }));
    }
    return visible;
  }
}
