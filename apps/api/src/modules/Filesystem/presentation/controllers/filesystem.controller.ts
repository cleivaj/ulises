import { inject, injectable } from "tsyringe";
import { RequestHandler } from "express";
import { TOKENS } from "../../../../shared/container/tokens";
import { ListFolderUseCase } from "../../application/useCases/ListFolder.useCase";
import { ListTrashUseCase } from "../../application/useCases/ListTrash.useCase";
import { SearchFilesUseCase } from "../../application/useCases/SearchFiles.useCase";
import { GetStorageUsageUseCase } from "../../application/useCases/GetStorageUsage.useCase";
import { CreateFolderUseCase } from "../../application/useCases/CreateFolder.useCase";
import { UpdateEntryUseCase } from "../../application/useCases/UpdateEntry.useCase";
import { TrashEntryUseCase } from "../../application/useCases/TrashEntry.useCase";
import { RestoreEntryUseCase } from "../../application/useCases/RestoreEntry.useCase";
import { DeleteEntryPermanentlyUseCase } from "../../application/useCases/DeleteEntryPermanently.useCase";
import { PresignUploadUseCase } from "../../application/useCases/PresignUpload.useCase";
import { CompleteUploadUseCase } from "../../application/useCases/CompleteUpload.useCase";
import { GetDownloadUrlUseCase } from "../../application/useCases/GetDownloadUrl.useCase";
import { ListFileVersionsUseCase } from "../../application/useCases/ListFileVersions.useCase";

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

    @inject(TOKENS.TrashEntryUseCase)
    private readonly trashEntryUseCase: TrashEntryUseCase,

    @inject(TOKENS.RestoreEntryUseCase)
    private readonly restoreEntryUseCase: RestoreEntryUseCase,

    @inject(TOKENS.DeleteEntryPermanentlyUseCase)
    private readonly deleteEntryPermanentlyUseCase: DeleteEntryPermanentlyUseCase,

    @inject(TOKENS.PresignUploadUseCase)
    private readonly presignUploadUseCase: PresignUploadUseCase,

    @inject(TOKENS.CompleteUploadUseCase)
    private readonly completeUploadUseCase: CompleteUploadUseCase,

    @inject(TOKENS.GetDownloadUrlUseCase)
    private readonly getDownloadUrlUseCase: GetDownloadUrlUseCase,

    @inject(TOKENS.ListFileVersionsUseCase)
    private readonly listFileVersionsUseCase: ListFileVersionsUseCase,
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
      const query = (req.validatedQuery ?? {}) as { q: string; limit?: number };
      const payload = await this.searchFilesUseCase.execute({
        query: query.q,
        limit: query.limit,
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
}
