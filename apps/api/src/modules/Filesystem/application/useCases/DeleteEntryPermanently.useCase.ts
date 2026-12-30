import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IFileVersionRepository } from "../../domain/repositories/IFileVersion.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { EntryNotFoundError } from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { collectSubtreeIds } from "../fileTree.helper";

export interface DeleteEntryPermanentlyDTO {
  id: string;
}

@injectable()
export class DeleteEntryPermanentlyUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IFileVersionRepository)
    private readonly versionRepository: IFileVersionRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: DeleteEntryPermanentlyDTO): Promise<void> {
    const entry = await this.fileRepository.findById(dto.id);
    if (!entry) throw new EntryNotFoundError();
    const resolver = await this.accessService.resolver();
    await resolver.requireEntry(entry, "EDITOR");
    if (!entry.isTrashed) {
      throw new BadRequestError("Only items in the trash can be permanently deleted");
    }

    const ids = await collectSubtreeIds(this.fileRepository, entry.id, true);
    const entries = (
      await Promise.all(ids.map((id) => this.fileRepository.findById(id)))
    ).filter((e): e is FileEntry => e !== null);

    const candidateBlobIds = new Set<string>();
    for (const e of entries) {
      if (e.blobId) candidateBlobIds.add(e.blobId);
    }
    for (const blobId of await this.versionRepository.findBlobIdsByFileIds(ids)) {
      candidateBlobIds.add(blobId);
    }

    let storageKeysToDelete: string[] = [];

    await withTransaction(async () => {
      await this.fileRepository.deleteManyByIds(ids);

      if (candidateBlobIds.size > 0) {
        const unreferenced = await this.blobRepository.findUnreferencedByIds([
          ...candidateBlobIds,
        ]);
        storageKeysToDelete = unreferenced.flatMap((b) => [
          b.storageKey,
          ...(b.thumbnailKey ? [b.thumbnailKey] : []),
        ]);
        if (unreferenced.length > 0) {
          await this.blobRepository.deleteByIds(unreferenced.map((b) => b.id));
        }
      }
    });

    // Limpeza best-effort dos objetos no storage depois do commit.
    for (const key of storageKeysToDelete) {
      await this.storage.delete(key).catch(() => undefined);
    }
  }
}
