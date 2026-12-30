import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import type { FileAccessRole, FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IFileVersionRepository } from "../../domain/repositories/IFileVersion.repository";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { FileVersion } from "../../domain/entities/FileVersion.entity";
import { InvalidMoveError, NotAFolderError } from "../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant, resolveAvailableName } from "../fileTree.helper";
import { FileAccessService } from "../FileAccess.service";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

export interface CopyEntryDTO {
  id: string;
  parentId?: string | null;
}

@injectable()
export class CopyEntryUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IFileVersionRepository)
    private readonly versionRepository: IFileVersionRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: CopyEntryDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();
    const resolver = await this.accessService.resolver();

    const sourceAccess = await resolver.requireActive(dto.id, "VIEWER");
    const source = sourceAccess.entry;

    const targetParentId = dto.parentId ?? null;
    let ownerId = ctx.userId;
    let accessRole: FileAccessRole = "OWNER";
    if (targetParentId) {
      const parentAccess = await resolver.requireActive(targetParentId, "EDITOR");
      const parent = parentAccess.entry;
      if (!parent.isFolder) throw new NotAFolderError();
      if (
        source.isFolder &&
        (targetParentId === source.id ||
          (await isSelfOrDescendant(this.fileRepository, source.id, targetParentId)))
      ) {
        throw new InvalidMoveError(
          "Cannot copy a folder into itself or one of its descendants",
        );
      }
      ownerId = parentAccess.root.ownerId;
      accessRole = parentAccess.role;
    }

    const name = await resolveAvailableName(
      this.fileRepository,
      targetParentId,
      source.name,
    );
    const copied = await withTransaction(() =>
      this.copyNode(source, targetParentId, name, ownerId, ctx.userId, ctx.workspaceId),
    );
    return toFileEntryResponse(copied, { accessRole });
  }

  private async copyNode(
    source: FileEntry,
    parentId: string | null,
    name: string,
    ownerId: string,
    authorId: string,
    workspaceId: string,
  ): Promise<FileEntry> {
    const now = new Date();
    const copy = new FileEntry(
      randomUUID(),
      workspaceId,
      parentId,
      name,
      source.kind,
      source.mimeType,
      source.size,
      source.blobId,
      source.version,
      null,
      ownerId,
      now,
      now,
    );
    await this.fileRepository.create(copy);

    if (source.isFolder) {
      const children = await this.fileRepository.findActiveChildren(source.id);
      for (const child of children) {
        await this.copyNode(child, copy.id, child.name, ownerId, authorId, workspaceId);
      }
      return copy;
    }

    // Copia o histórico de versões partilhando os mesmos blobs (sem duplicar
    // storage); o delete permanente só limpa blobs sem referências.
    const versions = await this.versionRepository.findByFileIdWithBlob(source.id);
    if (versions.length > 0) {
      for (const item of versions) {
        await this.versionRepository.create(
          new FileVersion(
            randomUUID(),
            copy.id,
            item.blob.id,
            item.version.version,
            authorId,
            now,
          ),
        );
      }
    } else if (source.blobId) {
      await this.versionRepository.create(
        new FileVersion(
          randomUUID(),
          copy.id,
          source.blobId,
          source.version,
          authorId,
          now,
        ),
      );
    }
    return copy;
  }
}
