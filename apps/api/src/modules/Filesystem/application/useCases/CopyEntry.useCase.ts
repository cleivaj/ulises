import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IFileVersionRepository } from "../../domain/repositories/IFileVersion.repository";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { FileVersion } from "../../domain/entities/FileVersion.entity";
import {
  EntryNotFoundError,
  InvalidMoveError,
  NotAFolderError,
} from "../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant, resolveAvailableName } from "../fileTree.helper";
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
  ) {}

  async execute(dto: CopyEntryDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();

    const source = await this.fileRepository.findActiveById(dto.id);
    if (!source) throw new EntryNotFoundError();

    const targetParentId = dto.parentId ?? null;
    if (targetParentId) {
      const parent = await this.fileRepository.findActiveById(targetParentId);
      if (!parent) throw new EntryNotFoundError("Destination folder not found");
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
    }

    const name = await resolveAvailableName(
      this.fileRepository,
      targetParentId,
      source.name,
    );
    const copied = await withTransaction(() =>
      this.copyNode(source, targetParentId, name, ctx.userId, ctx.workspaceId),
    );
    return toFileEntryResponse(copied);
  }

  private async copyNode(
    source: FileEntry,
    parentId: string | null,
    name: string,
    userId: string,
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
      userId,
      now,
      now,
    );
    await this.fileRepository.create(copy);

    if (source.isFolder) {
      const children = await this.fileRepository.findActiveChildren(source.id);
      for (const child of children) {
        await this.copyNode(child, copy.id, child.name, userId, workspaceId);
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
            userId,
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
          userId,
          now,
        ),
      );
    }
    return copy;
  }
}
