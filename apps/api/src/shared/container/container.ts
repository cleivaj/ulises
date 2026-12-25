import { setupUserContainer } from "./containers/User.container";
import { setupWorkspaceContainer } from "./containers/Workspace.container";
import { setupAuthContainer } from "./containers/Auth.container";
import { setupFilesystemContainer } from "./containers/Filesystem.container";

let initialized = false;

export function setupContainer(): void {
  if (initialized) return;
  initialized = true;
  setupUserContainer();
  setupWorkspaceContainer();
  setupAuthContainer();
  setupFilesystemContainer();
}
