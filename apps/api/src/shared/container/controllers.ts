import { container } from "tsyringe";
import { TOKENS } from "./tokens";
import { setupContainer } from "./container";
import { AuthController } from "../../modules/Auth/presentation/controllers/auth.controller";
import { WorkspaceController } from "../../modules/Workspace/presentation/controllers/workspace.controller";
import { FilesystemController } from "../../modules/Filesystem/presentation/controllers/filesystem.controller";
import { PublicShareController } from "../../modules/Filesystem/presentation/controllers/publicShare.controller";

// O container tem de estar pronto antes de qualquer rota resolver um controller
// (os módulos de rotas resolvem no arranque, ao registar as rotas).
setupContainer();

export function getAuthController(): AuthController {
  return container.resolve<AuthController>(TOKENS.AuthController);
}

export function getWorkspaceController(): WorkspaceController {
  return container.resolve<WorkspaceController>(TOKENS.WorkspaceController);
}

export function getFilesystemController(): FilesystemController {
  return container.resolve<FilesystemController>(TOKENS.FilesystemController);
}

export function getPublicShareController(): PublicShareController {
  return container.resolve<PublicShareController>(TOKENS.PublicShareController);
}
