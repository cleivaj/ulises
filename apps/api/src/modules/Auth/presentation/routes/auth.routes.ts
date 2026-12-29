import { Router } from "express";
import { getAuthController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { validateBody } from "../../../../shared/middleware/zod-validation.middleware";
import { createRateLimiter } from "../../../../shared/middleware/rateLimit.middleware";
import {
  ChangePasswordSchema,
  LoginSchema,
  LogoutSchema,
  RefreshTokenSchema,
  RegisterSchema,
  UpdateProfileSchema,
} from "../schemas/Auth.schema";

const router = Router();
const controller = getAuthController();

// Proteção contra força bruta / criação massiva de contas (por IP).
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 60, name: "auth" });
const refreshLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  name: "refresh",
});

router.get("/config", controller.config);
router.post("/register", authLimiter, validateBody(RegisterSchema), controller.register);
router.post("/login", authLimiter, validateBody(LoginSchema), controller.login);
router.post("/refresh", refreshLimiter, validateBody(RefreshTokenSchema), controller.refresh);
router.post("/logout", validateBody(LogoutSchema), controller.logout);
router.get("/me", authenticate, controller.me);
router.patch(
  "/profile",
  authenticate,
  authLimiter,
  validateBody(UpdateProfileSchema),
  controller.updateProfile,
);
router.post(
  "/change-password",
  authenticate,
  authLimiter,
  validateBody(ChangePasswordSchema),
  controller.changePassword,
);

export default router;
