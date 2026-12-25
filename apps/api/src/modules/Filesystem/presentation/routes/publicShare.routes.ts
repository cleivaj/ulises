import { Router } from "express";
import { getPublicShareController } from "../../../../shared/container/controllers";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../../../../shared/middleware/zod-validation.middleware";
import { createRateLimiter } from "../../../../shared/middleware/rateLimit.middleware";
import {
  PublicShareQuerySchema,
  ShareTokenParamSchema,
  UnlockShareSchema,
} from "../schemas/Filesystem.schema";

// Rotas públicas (sem Bearer/workspace): o token do link é a credencial.
// Shares com password exigem o X-Share-Token devolvido por /unlock.
const router = Router();
const controller = getPublicShareController();
// Limita tentativas de password em links protegidos (por IP).
const unlockLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });

router.get("/:token", validateParams(ShareTokenParamSchema), controller.meta);
router.post(
  "/:token/unlock",
  unlockLimiter,
  validateParams(ShareTokenParamSchema),
  validateBody(UnlockShareSchema),
  controller.unlock,
);
router.get(
  "/:token/content",
  validateParams(ShareTokenParamSchema),
  validateQuery(PublicShareQuerySchema),
  controller.content,
);
router.get(
  "/:token/download",
  validateParams(ShareTokenParamSchema),
  validateQuery(PublicShareQuerySchema),
  controller.download,
);
router.get(
  "/:token/zip",
  validateParams(ShareTokenParamSchema),
  validateQuery(PublicShareQuerySchema),
  controller.zip,
);

export default router;
