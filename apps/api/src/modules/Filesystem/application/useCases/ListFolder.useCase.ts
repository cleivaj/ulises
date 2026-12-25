import { inject, injectable } from "tsyringe";
import type { BreadcrumbDTO, FolderListingDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { EntryNotFoundError, NotAFolderError } from "../../domain/errors/Filesystem.errors";
import { buildAncestorChain } from "../fileTree.helper";
import {
  ROOT_BREADCRUMB,
  toBreadcrumb,
  toFileEntryResponse,
} from "../dtos/Filesystem.dto";

export interface ListFolderDTO {
  parentId: string | null;
}

@injectable()
export class ListFolderUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(dto: ListFolderDTO): Promise<FolderListingDTO> {
    const parentId = dto.parentId ?? null;

    if (parentId) {
      const folder = await this.fileRepository.findActiveById(parentId);
      if (!folder) throw new EntryNotFoundError("Folder not found");
      if (!folder.isFolder) throw new NotAFolderError();
    }

    const items = await this.fileRepository.findActiveChildren(parentId);
    items.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

    const chainIds = await buildAncestorChain(this.fileRepository, parentId);
    const breadcrumbs: BreadcrumbDTO[] = [ROOT_BREADCRUMB];
    for (const id of chainIds) {
      const node = await this.fileRepository.findById(id);
      if (node) breadcrumbs.push(toBreadcrumb(node));
    }

    return {
      items: items.map(toFileEntryResponse),
      breadcrumbs,
    };
  }
}
