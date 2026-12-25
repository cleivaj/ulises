import { inject, injectable } from "tsyringe";
import type { ShareBreadcrumbDTO, ShareContentDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { BadRequestError } from "../../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../../domain/services/IStorage.service";
import { FileEntry } from "../../../domain/entities/FileEntry.entity";
import { EntryNotFoundError } from "../../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant } from "../../fileTree.helper";
import { toShareEntryResponse } from "../../dtos/Filesystem.dto";
import { assertShareAccess, ResolveShareUseCase } from "./ResolveShare.useCase";

export interface GetPublicShareContentDTO {
  token: string;
  accessToken?: string;
  parentId?: string;
}

@injectable()
export class GetPublicShareContentUseCase {
  constructor(
    @inject(TOKENS.ResolveShareUseCase)
    private readonly resolveShare: ResolveShareUseCase,

    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
  ) {}

  async execute(dto: GetPublicShareContentDTO): Promise<ShareContentDTO> {
    const { share, entry } = await this.resolveShare.execute(dto.token);
    assertShareAccess(share.id, dto.accessToken);

    const expiresAt = share.expiresAt ? share.expiresAt.toISOString() : null;

    if (entry.isFile) {
      if (dto.parentId) throw new BadRequestError("A file share has no folders");
      if (!entry.blobId) throw new EntryNotFoundError("File content is missing");
      const blob = await this.blobRepository.findById(entry.blobId);
      if (!blob) throw new EntryNotFoundError("File content is missing");
      const presigned = await this.storage.createDownloadUrl(blob.storageKey, entry.name);
      return {
        kind: "FILE",
        name: entry.name,
        mimeType: entry.mimeType,
        size: entry.size,
        expiresAt,
        downloadUrl: presigned.url,
      };
    }

    const root = entry;
    const currentId = dto.parentId ?? root.id;
    let current: FileEntry | null;
    if (currentId === root.id) {
      current = root;
    } else {
      current = await this.fileRepository.findActiveById(currentId);
      if (!current || !current.isFolder) throw new EntryNotFoundError("Folder not found");
      if (!(await isSelfOrDescendant(this.fileRepository, root.id, current.id))) {
        throw new EntryNotFoundError("Folder not found");
      }
    }

    const children = await this.fileRepository.findActiveChildren(current.id);
    children.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

    // Breadcrumbs relativos à raiz partilhada (a raiz tem id null no cliente).
    const chain: FileEntry[] = [current];
    let cursor: FileEntry | null = current;
    const visited = new Set<string>([current.id]);
    while (cursor && cursor.id !== root.id) {
      const parentId: string | null = cursor.parentId;
      if (!parentId || visited.has(parentId)) break;
      visited.add(parentId);
      cursor = await this.fileRepository.findById(parentId);
      if (cursor) chain.unshift(cursor);
    }
    const breadcrumbs: ShareBreadcrumbDTO[] = chain.map((node) => ({
      id: node.id === root.id ? null : node.id,
      name: node.name,
    }));

    return {
      kind: "FOLDER",
      name: root.name,
      mimeType: null,
      size: 0,
      expiresAt,
      entries: children.map(toShareEntryResponse),
      breadcrumbs,
      currentFolderId: current.id,
    };
  }
}
