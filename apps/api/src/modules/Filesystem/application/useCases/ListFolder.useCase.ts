import { inject, injectable } from "tsyringe";
import type { BreadcrumbDTO, FileAccessRole, FolderListingDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IFolderShareRepository } from "../../domain/repositories/IFolderShare.repository";
import { EntryNotFoundError, NotAFolderError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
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

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,
  ) {}

  async execute(dto: ListFolderDTO): Promise<FolderListingDTO> {
    const parentId = dto.parentId ?? null;
    const resolver = await this.accessService.resolver();

    if (!parentId) {
      const { owned, shared } = await resolver.accessibleRoots();
      const combined: Array<{ entry: (typeof owned)[number]; role: FileAccessRole }> = [
        ...owned.map((entry) => ({ entry, role: "OWNER" as FileAccessRole })),
        ...shared.map((item) => ({ entry: item.entry, role: item.role })),
      ];
      combined.sort((a, b) => {
        if (a.entry.isFolder !== b.entry.isFolder) return a.entry.isFolder ? -1 : 1;
        return a.entry.name.localeCompare(b.entry.name, undefined, { sensitivity: "base" });
      });
      const counts = await this.folderShareRepository.countByEntryIds(
        combined.filter((item) => item.entry.isFolder).map((item) => item.entry.id),
      );
      return {
        items: combined.map((item) =>
          toFileEntryResponse(item.entry, {
            accessRole: item.role,
            sharedWithCount: item.entry.isFolder ? counts.get(item.entry.id) : undefined,
          }),
        ),
        breadcrumbs: [ROOT_BREADCRUMB],
        accessRole: "OWNER",
      };
    }

    const parentAccess = await resolver.requireActive(parentId, "VIEWER");
    if (!parentAccess.entry.isFolder) throw new NotAFolderError();

    const items = await this.fileRepository.findActiveChildren(parentId);
    items.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    const counts = await this.folderShareRepository.countByEntryIds(
      items.filter((item) => item.isFolder).map((item) => item.id),
    );
    const visibleChain = await resolver.visibleChain(parentAccess.entry);
    const breadcrumbs: BreadcrumbDTO[] = [ROOT_BREADCRUMB];
    if (visibleChain.length > 0) {
      for (const node of visibleChain) breadcrumbs.push(toBreadcrumb(node));
    } else {
      // Fallback (não deve acontecer com acesso válido).
      breadcrumbs.push(toBreadcrumb(parentAccess.entry));
    }

    return {
      items: items.map((child) =>
        toFileEntryResponse(child, {
          accessRole: resolver.roleForChild(parentAccess, child),
          sharedWithCount: child.isFolder ? counts.get(child.id) : undefined,
        }),
      ),
      breadcrumbs,
      accessRole: parentAccess.role,
    };
  }
}
