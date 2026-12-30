import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { FileAccessService } from "../FileAccess.service";
import { collectSubtreeIds } from "../fileTree.helper";

export interface TrashEntryDTO {
  id: string;
}

@injectable()
export class TrashEntryUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: TrashEntryDTO): Promise<void> {
    requireTenantContext();

    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(dto.id, "EDITOR");

    await withTransaction(async () => {
      const trashedAt = new Date();
      const ids = entry.isFolder
        ? await collectSubtreeIds(this.fileRepository, entry.id, false)
        : [entry.id];

      await this.fileRepository.updateManyDeletedAt(ids, trashedAt);
    });
  }
}
