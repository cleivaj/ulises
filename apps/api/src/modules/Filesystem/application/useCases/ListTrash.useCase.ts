import { inject, injectable } from "tsyringe";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

@injectable()
export class ListTrashUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(): Promise<FileEntryDTO[]> {
    const entries = await this.fileRepository.findTrashRoots();
    return entries.map(toFileEntryResponse);
  }
}
