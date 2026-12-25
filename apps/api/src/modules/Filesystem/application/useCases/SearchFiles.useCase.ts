import { inject, injectable } from "tsyringe";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

export interface SearchFilesDTO {
  query: string;
  limit?: number;
}

@injectable()
export class SearchFilesUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(dto: SearchFilesDTO): Promise<FileEntryDTO[]> {
    const query = dto.query.trim();
    if (!query) return [];
    const entries = await this.fileRepository.searchActive(query, dto.limit ?? 50);
    return entries.map(toFileEntryResponse);
  }
}
