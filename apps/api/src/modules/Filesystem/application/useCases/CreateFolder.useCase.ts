import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { validateEntryName } from "../../domain/utils/fileName.util";
import {
  EntryNotFoundError,
  NameAlreadyExistsError,
  NotAFolderError,
} from "../../domain/errors/Filesystem.errors";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

export interface CreateFolderDTO {
  name: string;
  parentId?: string | null;
}

@injectable()
export class CreateFolderUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(dto: CreateFolderDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();
    const name = validateEntryName(dto.name);
    const parentId = dto.parentId ?? null;

    if (parentId) {
      const parent = await this.fileRepository.findActiveById(parentId);
      if (!parent) throw new EntryNotFoundError("Parent folder not found");
      if (!parent.isFolder) throw new NotAFolderError();
    }

    const conflict = await this.fileRepository.findActiveSiblingByName(parentId, name);
    if (conflict) throw new NameAlreadyExistsError(name);

    const now = new Date();
    const entry = new FileEntry(
      randomUUID(),
      ctx.workspaceId,
      parentId,
      name,
      "FOLDER",
      null,
      0,
      null,
      1,
      null,
      ctx.userId,
      now,
      now,
    );
    await this.fileRepository.create(entry);
    return toFileEntryResponse(entry);
  }
}
