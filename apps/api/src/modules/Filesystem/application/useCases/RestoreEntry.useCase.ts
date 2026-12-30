import { inject, injectable } from "tsyringe";
import type { FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { ForbiddenError } from "../../../../shared/errors/http.errors";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { EntryNotFoundError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { collectTrashedSubtreeIds, resolveAvailableName } from "../fileTree.helper";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";

export interface RestoreEntryDTO {
  id: string;
}

@injectable()
export class RestoreEntryUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: RestoreEntryDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();

    const entry = await this.fileRepository.findById(dto.id);
    if (!entry || !entry.isTrashed) {
      throw new EntryNotFoundError("Item not found in trash");
    }
    const resolver = await this.accessService.resolver();
    const access = await resolver.requireEntry(entry, "EDITOR");
    const trashedAt = entry.deletedAt as Date;
    let movedToRoot = false;

    await withTransaction(async () => {
      // Restaura os descendentes que foram apagados no mesmo instante.
      const ids = await collectTrashedSubtreeIds(this.fileRepository, entry.id, trashedAt);
      await this.fileRepository.restoreMany(ids, trashedAt);

      entry.restore();

      // Se o pai original já não existe ou continua na lixeira, o item
      // restaurado volta para a raiz (com nome livre).
      if (entry.parentId) {
        const parent = await this.fileRepository.findById(entry.parentId);
        if (!parent || parent.isTrashed) {
          if (access.role !== "OWNER") {
            throw new ForbiddenError("Only the folder owner can restore this item to the root");
          }
          const available = await resolveAvailableName(
            this.fileRepository,
            null,
            entry.name,
            entry.id,
          );
          if (available !== entry.name) entry.rename(available);
          entry.moveTo(null);
          entry.setOwner(ctx.userId);
          movedToRoot = true;
        }
      }

      await this.fileRepository.update(entry);
    });

    return toFileEntryResponse(entry, {
      accessRole: movedToRoot ? "OWNER" : access.role,
    });
  }
}
