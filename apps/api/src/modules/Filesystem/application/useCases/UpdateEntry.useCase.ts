import { inject, injectable } from "tsyringe";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { validateEntryName } from "../../domain/utils/fileName.util";
import {
  EntryNotFoundError,
  InvalidMoveError,
  NameAlreadyExistsError,
  NotAFolderError,
} from "../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant } from "../fileTree.helper";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

export interface UpdateEntryDTO {
  id: string;
  name?: string;
  parentId?: string | null;
}

@injectable()
export class UpdateEntryUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(dto: UpdateEntryDTO): Promise<FileEntryDTO> {
    requireTenantContext();

    if (dto.name === undefined && dto.parentId === undefined) {
      throw new BadRequestError("Provide name and/or parentId to update");
    }

    const entry = await this.fileRepository.findActiveById(dto.id);
    if (!entry) throw new EntryNotFoundError();

    if (dto.name !== undefined) {
      const name = validateEntryName(dto.name);
      if (name !== entry.name) {
        const conflict = await this.fileRepository.findActiveSiblingByName(
          entry.parentId,
          name,
          entry.id,
        );
        if (conflict) throw new NameAlreadyExistsError(name);
        entry.rename(name);
      }
    }

    if (dto.parentId !== undefined) {
      const targetParentId = dto.parentId ?? null;
      if (targetParentId !== entry.parentId) {
        if (targetParentId === entry.id) {
          throw new InvalidMoveError("Cannot move an item into itself");
        }

        if (targetParentId) {
          const target = await this.fileRepository.findActiveById(targetParentId);
          if (!target) throw new EntryNotFoundError("Destination folder not found");
          if (!target.isFolder) throw new NotAFolderError();
          if (entry.isFolder && (await isSelfOrDescendant(this.fileRepository, entry.id, target.id))) {
            throw new InvalidMoveError("Cannot move a folder into itself or one of its descendants");
          }
        }

        const conflict = await this.fileRepository.findActiveSiblingByName(
          targetParentId,
          entry.name,
          entry.id,
        );
        if (conflict) throw new NameAlreadyExistsError(entry.name);
        entry.moveTo(targetParentId);
      }
    }

    await this.fileRepository.update(entry);
    return toFileEntryResponse(entry);
  }
}
