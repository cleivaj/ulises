import { Router } from "express";
import { getAuthController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { validateBody } from "../../../../shared/middleware/zod-validation.middleware";
import {
  LoginSchema,
  LogoutSchema,
  RefreshTokenSchema,
  RegisterSchema,
} from "../schemas/Auth.schema";

const router = Router();
const controller = getAuthController();

router.post("/register", validateBody(RegisterSchema), controller.register);
router.post("/login", validateBody(LoginSchema), controller.login);
router.post("/refresh", validateBody(RefreshTokenSchema), controller.refresh);
router.post("/logout", validateBody(LogoutSchema), controller.logout);
router.get("/me", authenticate, controller.me);

export default router;
