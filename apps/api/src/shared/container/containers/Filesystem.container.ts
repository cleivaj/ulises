import { container } from "tsyringe";
import { FILESYSTEM_TOKENS } from "../tokens/Filesystem.tokens";
import { FileEntryRepository } from "../../../modules/Filesystem/infrastructure/repositories/FileEntry.repository";
import { BlobRepository } from "../../../modules/Filesystem/infrastructure/repositories/Blob.repository";
import { FileVersionRepository } from "../../../modules/Filesystem/infrastructure/repositories/FileVersion.repository";
import { UploadSessionRepository } from "../../../modules/Filesystem/infrastructure/repositories/UploadSession.repository";
import { FolderShareRepository } from "../../../modules/Filesystem/infrastructure/repositories/FolderShare.repository";
import { FileAccessService } from "../../../modules/Filesystem/application/FileAccess.service";
import { ShareLinkRepository } from "../../../modules/Filesystem/infrastructure/repositories/ShareLink.repository";
import { ShareAccessLogRepository } from "../../../modules/Filesystem/infrastructure/repositories/ShareAccessLog.repository";
import { S3StorageService } from "../../../modules/Filesystem/infrastructure/services/S3Storage.service";
import { ZipService } from "../../../modules/Filesystem/infrastructure/services/Zip.service";
import { ThumbnailService } from "../../../modules/Filesystem/infrastructure/services/Thumbnail.service";
import { MaintenanceService } from "../../../modules/Filesystem/infrastructure/services/Maintenance.service";
import { ListFolderUseCase } from "../../../modules/Filesystem/application/useCases/ListFolder.useCase";
import { ListTrashUseCase } from "../../../modules/Filesystem/application/useCases/ListTrash.useCase";
import { SearchFilesUseCase } from "../../../modules/Filesystem/application/useCases/SearchFiles.useCase";
import { GetStorageUsageUseCase } from "../../../modules/Filesystem/application/useCases/GetStorageUsage.useCase";
import { CreateFolderUseCase } from "../../../modules/Filesystem/application/useCases/CreateFolder.useCase";
import { UpdateEntryUseCase } from "../../../modules/Filesystem/application/useCases/UpdateEntry.useCase";
import { CopyEntryUseCase } from "../../../modules/Filesystem/application/useCases/CopyEntry.useCase";
import { TrashEntryUseCase } from "../../../modules/Filesystem/application/useCases/TrashEntry.useCase";
import { RestoreEntryUseCase } from "../../../modules/Filesystem/application/useCases/RestoreEntry.useCase";
import { DeleteEntryPermanentlyUseCase } from "../../../modules/Filesystem/application/useCases/DeleteEntryPermanently.useCase";
import { PresignUploadUseCase } from "../../../modules/Filesystem/application/useCases/PresignUpload.useCase";
import { PresignUploadPartsUseCase } from "../../../modules/Filesystem/application/useCases/PresignUploadParts.useCase";
import { GetUploadStatusUseCase } from "../../../modules/Filesystem/application/useCases/GetUploadStatus.useCase";
import { AbortUploadUseCase } from "../../../modules/Filesystem/application/useCases/AbortUpload.useCase";
import { CompleteUploadUseCase } from "../../../modules/Filesystem/application/useCases/CompleteUpload.useCase";
import { ListFolderSharesUseCase } from "../../../modules/Filesystem/application/useCases/folderShares/ListFolderShares.useCase";
import { SetFolderShareUseCase } from "../../../modules/Filesystem/application/useCases/folderShares/SetFolderShare.useCase";
import { RemoveFolderShareUseCase } from "../../../modules/Filesystem/application/useCases/folderShares/RemoveFolderShare.useCase";
import { UploadContentUseCase } from "../../../modules/Filesystem/application/useCases/UploadContent.useCase";
import { GetDownloadUrlUseCase } from "../../../modules/Filesystem/application/useCases/GetDownloadUrl.useCase";
import { ListFileVersionsUseCase } from "../../../modules/Filesystem/application/useCases/ListFileVersions.useCase";
import { GetPreviewUrlUseCase } from "../../../modules/Filesystem/application/useCases/GetPreviewUrl.useCase";
import { GetPreviewContentUseCase } from "../../../modules/Filesystem/application/useCases/GetPreviewContent.useCase";
import { GetThumbnailUseCase } from "../../../modules/Filesystem/application/useCases/GetThumbnail.useCase";
import { GetFolderZipUseCase } from "../../../modules/Filesystem/application/useCases/GetFolderZip.useCase";
import { CreateShareLinkUseCase } from "../../../modules/Filesystem/application/useCases/share/CreateShareLink.useCase";
import { ListShareLinksUseCase } from "../../../modules/Filesystem/application/useCases/share/ListShareLinks.useCase";
import { RevokeShareLinkUseCase } from "../../../modules/Filesystem/application/useCases/share/RevokeShareLink.useCase";
import { ListShareEventsUseCase } from "../../../modules/Filesystem/application/useCases/share/ListShareEvents.useCase";
import { ResolveShareUseCase } from "../../../modules/Filesystem/application/useCases/share/ResolveShare.useCase";
import { GetPublicShareMetaUseCase } from "../../../modules/Filesystem/application/useCases/share/GetPublicShareMeta.useCase";
import { UnlockShareUseCase } from "../../../modules/Filesystem/application/useCases/share/UnlockShare.useCase";
import { GetPublicShareContentUseCase } from "../../../modules/Filesystem/application/useCases/share/GetPublicShareContent.useCase";
import { GetPublicShareDownloadUseCase } from "../../../modules/Filesystem/application/useCases/share/GetPublicShareDownload.useCase";
import { GetPublicShareZipUseCase } from "../../../modules/Filesystem/application/useCases/share/GetPublicShareZip.useCase";
import { FilesystemController } from "../../../modules/Filesystem/presentation/controllers/filesystem.controller";
import { PublicShareController } from "../../../modules/Filesystem/presentation/controllers/publicShare.controller";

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
  container.registerSingleton(
    FILESYSTEM_TOKENS.IShareLinkRepository,
    ShareLinkRepository,
  );
  container.registerSingleton(
    FILESYSTEM_TOKENS.IShareAccessLogRepository,
    ShareAccessLogRepository,
  );
  container.registerSingleton(FILESYSTEM_TOKENS.IStorageService, S3StorageService);
  container.registerSingleton(
    FILESYSTEM_TOKENS.IFolderShareRepository,
    FolderShareRepository,
  );
  container.registerSingleton(FILESYSTEM_TOKENS.FileAccessService, FileAccessService);
  container.registerSingleton(FILESYSTEM_TOKENS.IZipService, ZipService);
  container.registerSingleton(FILESYSTEM_TOKENS.ThumbnailService, ThumbnailService);
  container.registerSingleton(FILESYSTEM_TOKENS.MaintenanceService, MaintenanceService);
  container.register(FILESYSTEM_TOKENS.IThumbnailNotifier, {
    useFactory: (c) => c.resolve(FILESYSTEM_TOKENS.ThumbnailService),
  });

  container.register(FILESYSTEM_TOKENS.ListFolderUseCase, ListFolderUseCase);
  container.register(FILESYSTEM_TOKENS.ListTrashUseCase, ListTrashUseCase);
  container.register(FILESYSTEM_TOKENS.SearchFilesUseCase, SearchFilesUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetStorageUsageUseCase,
    GetStorageUsageUseCase,
  );
  container.register(FILESYSTEM_TOKENS.CreateFolderUseCase, CreateFolderUseCase);
  container.register(FILESYSTEM_TOKENS.UpdateEntryUseCase, UpdateEntryUseCase);
  container.register(FILESYSTEM_TOKENS.CopyEntryUseCase, CopyEntryUseCase);
  container.register(FILESYSTEM_TOKENS.TrashEntryUseCase, TrashEntryUseCase);
  container.register(FILESYSTEM_TOKENS.RestoreEntryUseCase, RestoreEntryUseCase);
  container.register(
    FILESYSTEM_TOKENS.DeleteEntryPermanentlyUseCase,
    DeleteEntryPermanentlyUseCase,
  );
  container.register(FILESYSTEM_TOKENS.PresignUploadUseCase, PresignUploadUseCase);
  container.register(
    FILESYSTEM_TOKENS.PresignUploadPartsUseCase,
    PresignUploadPartsUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.GetUploadStatusUseCase,
    GetUploadStatusUseCase,
  );
  container.register(FILESYSTEM_TOKENS.AbortUploadUseCase, AbortUploadUseCase);
  container.register(FILESYSTEM_TOKENS.CompleteUploadUseCase, CompleteUploadUseCase);
  container.register(
    FILESYSTEM_TOKENS.ListFolderSharesUseCase,
    ListFolderSharesUseCase,
  );
  container.register(FILESYSTEM_TOKENS.SetFolderShareUseCase, SetFolderShareUseCase);
  container.register(
    FILESYSTEM_TOKENS.RemoveFolderShareUseCase,
    RemoveFolderShareUseCase,
  );
  container.register(FILESYSTEM_TOKENS.UploadContentUseCase, UploadContentUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetDownloadUrlUseCase,
    GetDownloadUrlUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.ListFileVersionsUseCase,
    ListFileVersionsUseCase,
  );
  container.register(FILESYSTEM_TOKENS.GetPreviewUrlUseCase, GetPreviewUrlUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetPreviewContentUseCase,
    GetPreviewContentUseCase,
  );
  container.register(FILESYSTEM_TOKENS.GetThumbnailUseCase, GetThumbnailUseCase);
  container.register(FILESYSTEM_TOKENS.GetFolderZipUseCase, GetFolderZipUseCase);

  container.register(
    FILESYSTEM_TOKENS.CreateShareLinkUseCase,
    CreateShareLinkUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.ListShareLinksUseCase,
    ListShareLinksUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.RevokeShareLinkUseCase,
    RevokeShareLinkUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.ListShareEventsUseCase,
    ListShareEventsUseCase,
  );
  container.register(FILESYSTEM_TOKENS.ResolveShareUseCase, ResolveShareUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetPublicShareMetaUseCase,
    GetPublicShareMetaUseCase,
  );
  container.register(FILESYSTEM_TOKENS.UnlockShareUseCase, UnlockShareUseCase);
  container.register(
    FILESYSTEM_TOKENS.GetPublicShareContentUseCase,
    GetPublicShareContentUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.GetPublicShareDownloadUseCase,
    GetPublicShareDownloadUseCase,
  );
  container.register(
    FILESYSTEM_TOKENS.GetPublicShareZipUseCase,
    GetPublicShareZipUseCase,
  );

  container.registerSingleton(
    FILESYSTEM_TOKENS.FilesystemController,
    FilesystemController,
  );
  container.registerSingleton(
    FILESYSTEM_TOKENS.PublicShareController,
    PublicShareController,
  );
}
