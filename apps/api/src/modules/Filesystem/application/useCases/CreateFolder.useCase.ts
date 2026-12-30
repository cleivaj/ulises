import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { validateEntryName } from "../../domain/utils/fileName.util";
import {
  NameAlreadyExistsError,
  NotAFolderError,
} from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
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

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: CreateFolderDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();
    const name = validateEntryName(dto.name);
    const parentId = dto.parentId ?? null;
    let ownerId = ctx.userId;
    let accessRole: "OWNER" | "EDITOR" | "VIEWER" = "OWNER";

    if (parentId) {
      const resolver = await this.accessService.resolver();
      const parentAccess = await resolver.requireActive(parentId, "EDITOR");
      if (!parentAccess.entry.isFolder) throw new NotAFolderError();
      ownerId = parentAccess.root.ownerId;
      accessRole = parentAccess.role;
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
      ownerId,
      now,
      now,
    );
    await this.fileRepository.create(entry);
    return toFileEntryResponse(entry, { accessRole });
  }
}
