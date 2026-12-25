import { inject, injectable } from "tsyringe";
import type {
  FileKind,
  SearchResultsDTO,
  SearchSort,
  SortOrder,
} from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { toSearchResultsResponse } from "../dtos/Filesystem.dto";

export interface SearchFilesDTO {
  query: string;
  kind?: FileKind;
  sort?: SearchSort;
  order?: SortOrder;
  limit?: number;
  offset?: number;
}

@injectable()
export class SearchFilesUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(dto: SearchFilesDTO): Promise<SearchResultsDTO> {
    const query = dto.query.trim();
    const limit = Math.min(100, Math.max(1, dto.limit ?? 50));
    const offset = Math.max(0, dto.offset ?? 0);
    const sort: SearchSort = dto.sort ?? "updatedAt";
    const order: SortOrder = dto.order ?? (sort === "name" ? "asc" : "desc");

    if (!query) {
      return toSearchResultsResponse([], 0, limit, offset);
    }

    const { items, total } = await this.fileRepository.searchActive({
      query,
      kind: dto.kind,
      sort,
      order,
      limit,
      offset,
    });

    return toSearchResultsResponse(items, total, limit, offset);
  }
}
