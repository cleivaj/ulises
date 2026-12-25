import type { WorkspaceRole } from "@ulises/shared";
import type { TenantContext } from "../context/tenant.context";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name?: string;
      };
      workspace?: {
        workspaceId: string;
        userId: string;
        role: WorkspaceRole;
      };
      tenantContext?: TenantContext;
      validatedQuery?: unknown;
    }
  }
}

export {};
