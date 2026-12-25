import { Router } from "express";
import { getWorkspaceController } from "../../../../shared/container/controllers";
import { authenticate } from "../../../../shared/middleware/authenticate.middleware";
import { validateBody } from "../../../../shared/middleware/zod-validation.middleware";
import { CreateWorkspaceSchema } from "../schemas/Workspace.schema";

const router = Router();
const controller = getWorkspaceController();

router.use(authenticate);

router.get("/", controller.list);
router.post("/", validateBody(CreateWorkspaceSchema), controller.create);

export default router;
