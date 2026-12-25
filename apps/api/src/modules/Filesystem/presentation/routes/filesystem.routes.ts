import { Router } from "express";
import { getFilesystemController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { requireWorkspace } from "../../../../shared/middleware/tenant.middleware";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../../../../shared/middleware/zod-validation.middleware";
import {
  CompleteUploadSchema,
  CreateFolderSchema,
  CreateShareLinkSchema,
  IdParamSchema,
  ListQuerySchema,
  PresignUploadSchema,
  SearchQuerySchema,
  ShareIdParamSchema,
  UpdateEntrySchema,
} from "../schemas/Filesystem.schema";

const router = Router();
const controller = getFilesystemController();

router.use(authenticate, requireWorkspace);

// Rotas literais antes das rotas com /:id.
router.get("/", validateQuery(ListQuerySchema), controller.list);
router.get("/trash", controller.listTrash);
router.get("/search", validateQuery(SearchQuerySchema), controller.search);
router.get("/usage", controller.usage);

router.post("/folders", validateBody(CreateFolderSchema), controller.createFolder);
router.post("/upload/presign", validateBody(PresignUploadSchema), controller.presignUpload);
router.post("/upload/complete", validateBody(CompleteUploadSchema), controller.completeUpload);

router.get("/:id/download", validateParams(IdParamSchema), controller.download);
router.get("/:id/preview", validateParams(IdParamSchema), controller.preview);
router.get("/:id/zip", validateParams(IdParamSchema), controller.downloadZip);
router.get("/:id/versions", validateParams(IdParamSchema), controller.listVersions);

router.get("/:id/shares", validateParams(IdParamSchema), controller.listShares);
router.post(
  "/:id/shares",
  validateParams(IdParamSchema),
  validateBody(CreateShareLinkSchema),
  controller.createShare,
);
router.delete(
  "/:id/shares/:shareId",
  validateParams(ShareIdParamSchema),
  controller.revokeShare,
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
