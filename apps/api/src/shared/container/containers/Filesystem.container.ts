import { container } from "tsyringe";
import { FILESYSTEM_TOKENS } from "../tokens/Filesystem.tokens";
import { FileEntryRepository } from "../../../modules/Filesystem/infrastructure/repositories/FileEntry.repository";
import { BlobRepository } from "../../../modules/Filesystem/infrastructure/repositories/Blob.repository";
import { FileVersionRepository } from "../../../modules/Filesystem/infrastructure/repositories/FileVersion.repository";
import { UploadSessionRepository } from "../../../modules/Filesystem/infrastructure/repositories/UploadSession.repository";
import { S3StorageService } from "../../../modules/Filesystem/infrastructure/services/S3Storage.service";
import { ListFolderUseCase } from "../../../modules/Filesystem/application/useCases/ListFolder.useCase";
import { ListTrashUseCase } from "../../../modules/Filesystem/application/useCases/ListTrash.useCase";
import { SearchFilesUseCase } from "../../../modules/Filesystem/application/useCases/SearchFiles.useCase";
import { GetStorageUsageUseCase } from "../../../modules/Filesystem/application/useCases/GetStorageUsage.useCase";
import { CreateFolderUseCase } from "../../../modules/Filesystem/application/useCases/CreateFolder.useCase";
import { UpdateEntryUseCase } from "../../../modules/Filesystem/application/useCases/UpdateEntry.useCase";
import { TrashEntryUseCase } from "../../../modules/Filesystem/application/useCases/TrashEntry.useCase";
import { RestoreEntryUseCase } from "../../../modules/Filesystem/application/useCases/RestoreEntry.useCase";
import { DeleteEntryPermanentlyUseCase } from "../../../modules/Filesystem/application/useCases/DeleteEntryPermanently.useCase";
import { PresignUploadUseCase } from "../../../modules/Filesystem/application/useCases/PresignUpload.useCase";
import { CompleteUploadUseCase } from "../../../modules/Filesystem/application/useCases/CompleteUpload.useCase";
import { GetDownloadUrlUseCase } from "../../../modules/Filesystem/application/useCases/GetDownloadUrl.useCase";
import { ListFileVersionsUseCase } from "../../../modules/Filesystem/application/useCases/ListFileVersions.useCase";
import { FilesystemController } from "../../../modules/Filesystem/presentation/controllers/filesystem.controller";

export function setupFilesystemContainer(): void {
  container.registerSingleton(
    FILESYSTEM_TOKENS.IFileEntryRepository,
    FileEntryRepository,
  );
  container.registerSingleton(FILESYSTEM_TOKENS.IBlobRepository, BlobRepository);
  container.registerSingleton(
    FILESYSTEM_TOKENS.IFileVersionRepository,
    FileVersionRepository,
  );
  container.registerSingleton(
    FILESYSTEM_TOKENS.IUploadSessionRepository,
    UploadSessionRepository,
  );
  container.registerSingleton(FILESYSTEM_TOKENS.IStorageService, S3StorageService);

  container.register(FILESYSTEM_TOKENS.ListFolderUseCase, ListFolderUseCase);
  container.register(FILESYSTEM_TOKENS.ListTrashUseCase, ListTrashUseCase);
  container.register(FILESYSTEM_TOKENS.SearchFilesUseCase, SearchFilesUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetStorageUsageUseCase,
    GetStorageUsageUseCase,
  );
  container.register(FILESYSTEM_TOKENS.CreateFolderUseCase, CreateFolderUseCase);
  container.register(FILESYSTEM_TOKENS.UpdateEntryUseCase, UpdateEntryUseCase);
  container.register(FILESYSTEM_TOKENS.TrashEntryUseCase, TrashEntryUseCase);
  container.register(FILESYSTEM_TOKENS.RestoreEntryUseCase, RestoreEntryUseCase);
  container.register(
    FILESYSTEM_TOKENS.DeleteEntryPermanentlyUseCase,
    DeleteEntryPermanentlyUseCase,
  );
  container.register(FILESYSTEM_TOKENS.PresignUploadUseCase, PresignUploadUseCase);
  container.register(FILESYSTEM_TOKENS.CompleteUploadUseCase, CompleteUploadUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetDownloadUrlUseCase,
    GetDownloadUrlUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.ListFileVersionsUseCase,
    ListFileVersionsUseCase,
  );

  container.registerSingleton(
    FILESYSTEM_TOKENS.FilesystemController,
    FilesystemController,
  );
}
