import { inject, injectable } from "tsyringe";
import type { FileAccessRole, FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError, ForbiddenError } from "../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { validateEntryName } from "../../domain/utils/fileName.util";
import {
  InvalidMoveError,
  NameAlreadyExistsError,
  NotAFolderError,
} from "../../domain/errors/Filesystem.errors";
import { isSelfOrDescendant } from "../fileTree.helper";
import { FileAccessService } from "../FileAccess.service";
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

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: UpdateEntryDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();

    if (dto.name === undefined && dto.parentId === undefined) {
      throw new BadRequestError("Provide name and/or parentId to update");
    }

    const resolver = await this.accessService.resolver();
    const entryAccess = await resolver.requireActive(dto.id, "EDITOR");
    const entry = entryAccess.entry;
    let resultRole: FileAccessRole = entryAccess.role;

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

        if (targetParentId === null) {
          if (entryAccess.role !== "OWNER") {
            throw new ForbiddenError("Only the folder owner can move items to the root");
          }
          entry.setOwner(ctx.userId);
          resultRole = "OWNER";
        } else {
          const targetAccess = await resolver.requireActive(targetParentId, "EDITOR");
          const target = targetAccess.entry;
          if (!target.isFolder) throw new NotAFolderError();
          if (entry.isFolder && (await isSelfOrDescendant(this.fileRepository, entry.id, target.id))) {
            throw new InvalidMoveError("Cannot move a folder into itself or one of its descendants");
          }
          if (entryAccess.root.id !== targetAccess.root.id) {
            entry.setOwner(targetAccess.root.ownerId);
            resultRole = targetAccess.role;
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
    return toFileEntryResponse(entry, { accessRole: resultRole });
  }
}
