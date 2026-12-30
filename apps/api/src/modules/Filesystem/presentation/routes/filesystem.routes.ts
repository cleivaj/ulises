import { raw, Router } from "express";
import { getFilesystemController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { requireWorkspace } from "../../../../shared/middleware/tenant.middleware";
import { createRateLimiter } from "../../../../shared/middleware/rateLimit.middleware";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../../../../shared/middleware/zod-validation.middleware";
import {
  CompleteUploadSchema,
  CopyEntrySchema,
  CreateFolderSchema,
  CreateShareLinkSchema,
  IdParamSchema,
  ListQuerySchema,
  FolderShareUserParamsSchema,
  PresignUploadPartsSchema,
  PresignUploadSchema,
  SearchQuerySchema,
  SetFolderShareSchema,
  ShareEventsQuerySchema,
  ShareIdParamSchema,
  UpdateEntrySchema,
  UploadIdParamSchema,
  UploadPartParamSchema,
} from "../schemas/Filesystem.schema";

const router = Router();
const controller = getFilesystemController();

router.use(authenticate, requireWorkspace);

// Uploads (presign/partes/complete/abort): limite generoso por IP para travar
// abuso sem perturbar uploads multipart (lotes de 50 ou upload proxy por parte).
const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 2000,
  name: "upload",
});

// Rotas literais antes das rotas com /:id.
router.get("/", validateQuery(ListQuerySchema), controller.list);
router.get("/trash", controller.listTrash);
router.get("/search", validateQuery(SearchQuerySchema), controller.search);
router.get("/usage", controller.usage);

router.post("/folders", validateBody(CreateFolderSchema), controller.createFolder);
router.post(
  "/upload/presign",
  uploadLimiter,
  validateBody(PresignUploadSchema),
  controller.presignUpload,
);
router.post(
  "/upload/complete",
  uploadLimiter,
  validateBody(CompleteUploadSchema),
  controller.completeUpload,
);
router.post(
  "/upload/:uploadId/parts/presign",
  uploadLimiter,
  validateParams(UploadIdParamSchema),
  validateBody(PresignUploadPartsSchema),
  controller.presignUploadParts,
);
router.put(
  "/upload/:uploadId/content",
  uploadLimiter,
  validateParams(UploadIdParamSchema),
  raw({ type: () => true, limit: "9mb" }),
  controller.uploadContent,
);
router.put(
  "/upload/:uploadId/parts/:partNumber",
  uploadLimiter,
  validateParams(UploadPartParamSchema),
  raw({ type: () => true, limit: "9mb" }),
  controller.uploadPartContent,
);
router.get(
  "/upload/:uploadId",
  validateParams(UploadIdParamSchema),
  controller.uploadStatus,
);
router.delete(
  "/upload/:uploadId",
  uploadLimiter,
  validateParams(UploadIdParamSchema),
  controller.abortUpload,
);

router.get("/:id/download", validateParams(IdParamSchema), controller.download);
router.get("/:id/preview", validateParams(IdParamSchema), controller.preview);
router.get("/:id/content", validateParams(IdParamSchema), controller.previewContent);
router.get("/:id/thumbnail", validateParams(IdParamSchema), controller.thumbnail);
router.get("/:id/zip", validateParams(IdParamSchema), controller.downloadZip);
router.get("/:id/versions", validateParams(IdParamSchema), controller.listVersions);

router.get(
  "/:id/folder-shares",
  validateParams(IdParamSchema),
  controller.listFolderShares,
);
router.post(
  "/:id/folder-shares",
  validateParams(IdParamSchema),
  validateBody(SetFolderShareSchema),
  controller.setFolderShare,
);
router.delete(
  "/:id/folder-shares/:userId",
  validateParams(FolderShareUserParamsSchema),
  controller.removeFolderShare,
);

router.get("/:id/shares", validateParams(IdParamSchema), controller.listShares);
router.post(
  "/:id/shares",
  validateParams(IdParamSchema),
  validateBody(CreateShareLinkSchema),
  controller.createShare,
);
router.get(
  "/:id/shares/:shareId/events",
  validateParams(ShareIdParamSchema),
  validateQuery(ShareEventsQuerySchema),
  controller.listShareEvents,
);
router.delete(
  "/:id/shares/:shareId",
  validateParams(ShareIdParamSchema),
  controller.revokeShare,
);

router.post(
  "/:id/copy",
  validateParams(IdParamSchema),
  validateBody(CopyEntrySchema),
  controller.copy,
);
router.patch(
  "/:id",
  validateParams(IdParamSchema),
  validateBody(UpdateEntrySchema),
  controller.update,
);
router.delete("/:id", validateParams(IdParamSchema), controller.trash);
router.post("/:id/restore", validateParams(IdParamSchema), controller.restore);
router.delete("/:id/permanent", validateParams(IdParamSchema), controller.deletePermanently);

export default router;
