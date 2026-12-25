import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { EntryNotFoundError } from "../../domain/errors/Filesystem.errors";
import { collectSubtreeIds } from "../fileTree.helper";

export interface TrashEntryDTO {
  id: string;
}

@injectable()
export class TrashEntryUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(dto: TrashEntryDTO): Promise<void> {
    requireTenantContext();

    await withTransaction(async () => {
      const entry = await this.fileRepository.findActiveById(dto.id);
      if (!entry) throw new EntryNotFoundError();

      const trashedAt = new Date();
      const ids = entry.isFolder
        ? await collectSubtreeIds(this.fileRepository, entry.id, false)
        : [entry.id];

      await this.fileRepository.updateManyDeletedAt(ids, trashedAt);
    });
  }
}
