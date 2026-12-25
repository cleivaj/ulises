import { USER_TOKENS } from "./User.tokens";
import { AUTH_TOKENS } from "./Auth.tokens";
import { WORKSPACE_TOKENS } from "./Workspace.tokens";
import { FILESYSTEM_TOKENS } from "./Filesystem.tokens";

export const TOKENS = {
  ...USER_TOKENS,
  ...AUTH_TOKENS,
  ...WORKSPACE_TOKENS,
  ...FILESYSTEM_TOKENS,
} as const;
