import { inject, injectable } from "tsyringe";
import { RequestHandler } from "express";
import { TOKENS } from "../../../../shared/container/tokens";
import { ListFolderUseCase } from "../../application/useCases/ListFolder.useCase";
import { ListTrashUseCase } from "../../application/useCases/ListTrash.useCase";
import { SearchFilesUseCase } from "../../application/useCases/SearchFiles.useCase";
import { GetStorageUsageUseCase } from "../../application/useCases/GetStorageUsage.useCase";
import { CreateFolderUseCase } from "../../application/useCases/CreateFolder.useCase";
import { UpdateEntryUseCase } from "../../application/useCases/UpdateEntry.useCase";
import { CopyEntryUseCase } from "../../application/useCases/CopyEntry.useCase";
import { TrashEntryUseCase } from "../../application/useCases/TrashEntry.useCase";
import { RestoreEntryUseCase } from "../../application/useCases/RestoreEntry.useCase";
import { DeleteEntryPermanentlyUseCase } from "../../application/useCases/DeleteEntryPermanently.useCase";
import { PresignUploadUseCase } from "../../application/useCases/PresignUpload.useCase";
import { PresignUploadPartsUseCase } from "../../application/useCases/PresignUploadParts.useCase";
import { GetUploadStatusUseCase } from "../../application/useCases/GetUploadStatus.useCase";
import { AbortUploadUseCase } from "../../application/useCases/AbortUpload.useCase";
import { CompleteUploadUseCase } from "../../application/useCases/CompleteUpload.useCase";
import { ListFolderSharesUseCase } from "../../application/useCases/folderShares/ListFolderShares.useCase";
import { SetFolderShareUseCase } from "../../application/useCases/folderShares/SetFolderShare.useCase";
import { RemoveFolderShareUseCase } from "../../application/useCases/folderShares/RemoveFolderShare.useCase";
import { UploadContentUseCase } from "../../application/useCases/UploadContent.useCase";
import { GetDownloadUrlUseCase } from "../../application/useCases/GetDownloadUrl.useCase";
import { ListFileVersionsUseCase } from "../../application/useCases/ListFileVersions.useCase";
import { GetPreviewUrlUseCase } from "../../application/useCases/GetPreviewUrl.useCase";
import { GetPreviewContentUseCase } from "../../application/useCases/GetPreviewContent.useCase";
import { GetThumbnailUseCase } from "../../application/useCases/GetThumbnail.useCase";
import { GetFolderZipUseCase } from "../../application/useCases/GetFolderZip.useCase";
import { CreateShareLinkUseCase } from "../../application/useCases/share/CreateShareLink.useCase";
import { ListShareLinksUseCase } from "../../application/useCases/share/ListShareLinks.useCase";
import { RevokeShareLinkUseCase } from "../../application/useCases/share/RevokeShareLink.useCase";
import { ListShareEventsUseCase } from "../../application/useCases/share/ListShareEvents.useCase";
import { sendZipResponse } from "../../../../shared/utils/zipResponse.util";
import type { FileKind, SearchSort, SortOrder } from "@ulises/shared";

@injectable()
export class FilesystemController {
  constructor(
    @inject(TOKENS.ListFolderUseCase)
    private readonly listFolderUseCase: ListFolderUseCase,

    @inject(TOKENS.ListTrashUseCase)
    private readonly listTrashUseCase: ListTrashUseCase,

    @inject(TOKENS.SearchFilesUseCase)
    private readonly searchFilesUseCase: SearchFilesUseCase,

    @inject(TOKENS.GetStorageUsageUseCase)
    private readonly getStorageUsageUseCase: GetStorageUsageUseCase,

    @inject(TOKENS.CreateFolderUseCase)
    private readonly createFolderUseCase: CreateFolderUseCase,

    @inject(TOKENS.UpdateEntryUseCase)
    private readonly updateEntryUseCase: UpdateEntryUseCase,

    @inject(TOKENS.CopyEntryUseCase)
    private readonly copyEntryUseCase: CopyEntryUseCase,

    @inject(TOKENS.TrashEntryUseCase)
    private readonly trashEntryUseCase: TrashEntryUseCase,

    @inject(TOKENS.RestoreEntryUseCase)
    private readonly restoreEntryUseCase: RestoreEntryUseCase,

    @inject(TOKENS.DeleteEntryPermanentlyUseCase)
    private readonly deleteEntryPermanentlyUseCase: DeleteEntryPermanentlyUseCase,

    @inject(TOKENS.PresignUploadUseCase)
    private readonly presignUploadUseCase: PresignUploadUseCase,

    @inject(TOKENS.PresignUploadPartsUseCase)
    private readonly presignUploadPartsUseCase: PresignUploadPartsUseCase,

    @inject(TOKENS.GetUploadStatusUseCase)
    private readonly getUploadStatusUseCase: GetUploadStatusUseCase,

    @inject(TOKENS.AbortUploadUseCase)
    private readonly abortUploadUseCase: AbortUploadUseCase,

    @inject(TOKENS.CompleteUploadUseCase)
    private readonly completeUploadUseCase: CompleteUploadUseCase,

    @inject(TOKENS.ListFolderSharesUseCase)
    private readonly listFolderSharesUseCase: ListFolderSharesUseCase,

    @inject(TOKENS.SetFolderShareUseCase)
    private readonly setFolderShareUseCase: SetFolderShareUseCase,

    @inject(TOKENS.RemoveFolderShareUseCase)
    private readonly removeFolderShareUseCase: RemoveFolderShareUseCase,

    @inject(TOKENS.UploadContentUseCase)
    private readonly uploadContentUseCase: UploadContentUseCase,

    @inject(TOKENS.GetDownloadUrlUseCase)
    private readonly getDownloadUrlUseCase: GetDownloadUrlUseCase,

    @inject(TOKENS.ListFileVersionsUseCase)
    private readonly listFileVersionsUseCase: ListFileVersionsUseCase,

    @inject(TOKENS.GetPreviewUrlUseCase)
    private readonly getPreviewUrlUseCase: GetPreviewUrlUseCase,

    @inject(TOKENS.GetPreviewContentUseCase)
    private readonly getPreviewContentUseCase: GetPreviewContentUseCase,

    @inject(TOKENS.GetThumbnailUseCase)
    private readonly getThumbnailUseCase: GetThumbnailUseCase,

    @inject(TOKENS.GetFolderZipUseCase)
    private readonly getFolderZipUseCase: GetFolderZipUseCase,

    @inject(TOKENS.CreateShareLinkUseCase)
    private readonly createShareLinkUseCase: CreateShareLinkUseCase,

    @inject(TOKENS.ListShareLinksUseCase)
    private readonly listShareLinksUseCase: ListShareLinksUseCase,

    @inject(TOKENS.RevokeShareLinkUseCase)
    private readonly revokeShareLinkUseCase: RevokeShareLinkUseCase,

    @inject(TOKENS.ListShareEventsUseCase)
    private readonly listShareEventsUseCase: ListShareEventsUseCase,
  ) {}

  public readonly list: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const query = (req.validatedQuery ?? {}) as { parentId?: string };
      const payload = await this.listFolderUseCase.execute({
        parentId: query.parentId ?? null,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly listTrash: RequestHandler = async (_req, res, next): Promise<void> => {
    try {
      const payload = await this.listTrashUseCase.execute();
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly search: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const query = (req.validatedQuery ?? {}) as {
        q: string;
        kind?: FileKind;
        mime?: string;
        modifiedAfter?: string;
        modifiedBefore?: string;
        sort?: SearchSort;
        order?: SortOrder;
        limit?: number;
        offset?: number;
      };
      const payload = await this.searchFilesUseCase.execute({
        query: query.q,
        kind: query.kind,
        mime: query.mime,
        modifiedAfter: query.modifiedAfter,
        modifiedBefore: query.modifiedBefore,
        sort: query.sort,
        order: query.order,
        limit: query.limit,
        offset: query.offset,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly usage: RequestHandler = async (_req, res, next): Promise<void> => {
    try {
      const payload = await this.getStorageUsageUseCase.execute();
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly createFolder: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.createFolderUseCase.execute({
        name: req.body.name,
        parentId: req.body.parentId ?? null,
      });
      res.status(201).json({ message: "Folder created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly update: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.updateEntryUseCase.execute({
        id: req.params.id as string,
        name: req.body.name,
        parentId: req.body.parentId,
      });
      res.status(200).json({ message: "Item updated", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly copy: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.copyEntryUseCase.execute({
        id: req.params.id as string,
        parentId: req.body.parentId ?? null,
      });
      res.status(201).json({ message: "Item copied", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly trash: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.trashEntryUseCase.execute({ id: req.params.id as string });
      res.status(200).json({ message: "Moved to trash", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly restore: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.restoreEntryUseCase.execute({
        id: req.params.id as string,
      });
      res.status(200).json({ message: "Item restored", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly deletePermanently: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.deleteEntryPermanentlyUseCase.execute({
        id: req.params.id as string,
      });
      res.status(200).json({ message: "Item deleted permanently", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly presignUpload: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.presignUploadUseCase.execute({
        name: req.body.name,
        mimeType: req.body.mimeType,
        size: req.body.size,
        parentId: req.body.parentId ?? null,
        fileId: req.body.fileId ?? null,
      });
      res.status(200).json({ message: "Upload URL created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly presignUploadParts: RequestHandler = async (
    req,
    res,
    next,
  ): Promise<void> => {
    try {
      const payload = await this.presignUploadPartsUseCase.execute({
        uploadId: req.params.uploadId as string,
        partNumbers: req.body.partNumbers,
      });
      res.status(200).json({ message: "Part upload URLs created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly uploadStatus: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.getUploadStatusUseCase.execute({
        uploadId: req.params.uploadId as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly abortUpload: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.abortUploadUseCase.execute({
        uploadId: req.params.uploadId as string,
      });
      res.status(200).json({ message: "Upload cancelled", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly completeUpload: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.completeUploadUseCase.execute({
        uploadId: req.body.uploadId,
        sha256: req.body.sha256,
      });
      res.status(200).json({ message: "Upload completed", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly uploadContent: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      await this.uploadContentUseCase.uploadSingle({
        uploadId: req.params.uploadId as string,
        body,
      });
      res.status(200).json({
        message: "Upload content stored",
        payload: { uploadId: req.params.uploadId, uploaded: true },
      });
    } catch (error) {
      next(error);
    }
  };

  public readonly uploadPartContent: RequestHandler = async (
    req,
    res,
    next,
  ): Promise<void> => {
    try {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const partNumber = Number(req.params.partNumber);
      await this.uploadContentUseCase.uploadPart({
        uploadId: req.params.uploadId as string,
        partNumber,
        body,
      });
      res.status(200).json({
        message: "Upload part stored",
        payload: { uploadId: req.params.uploadId, partNumber, uploaded: true },
      });
    } catch (error) {
      next(error);
    }
  };

  public readonly listFolderShares: RequestHandler = async (
    req,
    res,
    next,
  ): Promise<void> => {
    try {
      const payload = await this.listFolderSharesUseCase.execute({
        entryId: req.params.id as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly setFolderShare: RequestHandler = async (
    req,
    res,
    next,
  ): Promise<void> => {
    try {
      const payload = await this.setFolderShareUseCase.execute({
        entryId: req.params.id as string,
        userId: req.body.userId,
        role: req.body.role,
      });
      res.status(200).json({ message: "Folder access saved", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly removeFolderShare: RequestHandler = async (
    req,
    res,
    next,
  ): Promise<void> => {
    try {
      await this.removeFolderShareUseCase.execute({
        entryId: req.params.id as string,
        userId: req.params.userId as string,
      });
      res.status(200).json({ message: "Folder access removed", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly download: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.getDownloadUrlUseCase.execute({
        id: req.params.id as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly listVersions: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.listFileVersionsUseCase.execute({
        id: req.params.id as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly preview: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.getPreviewUrlUseCase.execute({
        id: req.params.id as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly previewContent: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const content = await this.getPreviewContentUseCase.execute(
        req.params.id as string,
      );
      const safeName = content.fileName.replace(/["\\\r\n]/g, "_");
      res.status(200);
      res.setHeader("Content-Type", content.mimeType);
      res.setHeader(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      );
      res.setHeader("Cache-Control", "no-store");
      content.stream.on("error", () => res.destroy());
      content.stream.pipe(res);
    } catch (error) {
      next(error);
    }
  };

  public readonly thumbnail: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.getThumbnailUseCase.execute({
        id: req.params.id as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly downloadZip: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const { stream, fileName } = await this.getFolderZipUseCase.execute({
        id: req.params.id as string,
      });
      sendZipResponse(res, stream, fileName);
    } catch (error) {
      next(error);
    }
  };

  public readonly createShare: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.createShareLinkUseCase.execute({
        entryId: req.params.id as string,
        expiresInHours: req.body.expiresInHours,
        password: req.body.password,
        allowDownload: req.body.allowDownload,
        maxDownloads: req.body.maxDownloads,
      });
      res.status(201).json({ message: "Share link created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly listShares: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.listShareLinksUseCase.execute({
        entryId: req.params.id as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly listShareEvents: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const query = (req.validatedQuery ?? {}) as { limit?: number };
      const payload = await this.listShareEventsUseCase.execute({
        entryId: req.params.id as string,
        shareId: req.params.shareId as string,
        limit: query.limit,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly revokeShare: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.revokeShareLinkUseCase.execute({
        entryId: req.params.id as string,
        shareId: req.params.shareId as string,
      });
      res.status(200).json({ message: "Share link revoked", payload: null });
    } catch (error) {
      next(error);
    }
  };
}
