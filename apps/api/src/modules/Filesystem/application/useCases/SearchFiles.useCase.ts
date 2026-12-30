import { inject, injectable } from "tsyringe";
import type {
  FileKind,
  SearchResultsDTO,
  SearchSort,
  SortOrder,
} from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IFolderShareRepository } from "../../domain/repositories/IFolderShare.repository";
import { FileAccessService } from "../FileAccess.service";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

export interface SearchFilesDTO {
  query: string;
  kind?: FileKind;
  mime?: string;
  modifiedAfter?: string;
  modifiedBefore?: string;
  sort?: SearchSort;
  order?: SortOrder;
  limit?: number;
  offset?: number;
}

function parseDateFilter(value: string | undefined, field: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestError(`${field} must be a valid ISO-8601 date`);
  }
  return date;
}

@injectable()
export class SearchFilesUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,
  ) {}

  async execute(dto: SearchFilesDTO): Promise<SearchResultsDTO> {
    const query = dto.query.trim();
    const limit = Math.min(100, Math.max(1, dto.limit ?? 50));
    const offset = Math.max(0, dto.offset ?? 0);
    const sort: SearchSort = dto.sort ?? "updatedAt";
    const order: SortOrder = dto.order ?? (sort === "name" ? "asc" : "desc");

    if (!query) {
      return { items: [], total: 0, limit, offset };
    }

    const modifiedAfter = parseDateFilter(dto.modifiedAfter, "modifiedAfter");
    const modifiedBefore = parseDateFilter(dto.modifiedBefore, "modifiedBefore");
    const mime = dto.mime?.trim().toLowerCase() || undefined;

    const candidates = await this.fileRepository.searchAllActive({
      query,
      kind: dto.kind,
      mime,
      modifiedAfter,
      modifiedBefore,
      sort,
      order,
    });
    const resolver = await this.accessService.resolver();
    const accessible: Array<{ entry: (typeof candidates)[number]; role: string }> = [];
    for (const entry of candidates) {
      const access = await resolver.resolve(entry);
      if (access) accessible.push({ entry, role: access.role });
    }
    const total = accessible.length;
    const page = accessible.slice(offset, offset + limit);
    const counts = await this.folderShareRepository.countByEntryIds(
      page.filter((item) => item.entry.isFolder).map((item) => item.entry.id),
    );
    return {
      items: page.map((item) =>
        toFileEntryResponse(item.entry, {
          accessRole: item.role as import("@ulises/shared").FileAccessRole,
          sharedWithCount: item.entry.isFolder ? counts.get(item.entry.id) : undefined,
        }),
      ),
      total,
      limit,
      offset,
    };
  }
}
