import { Prisma } from "../../generated/prisma";
import { getTenantContext, TenantContext } from "../context/tenant.context";

// Modelos cujas queries DEVEM ser isoladas por tenant (têm coluna workspaceId).
const TENANT_SCOPED_MODELS = new Set<string>([
  "WorkspaceMember",
  "Blob",
  "FileEntry",
  "UploadSession",
  "ShareLink",
  "ShareAccessLog",
  "FolderShare",
  "WorkspaceInvitation",
]);

// Operações que aceitam `where` e onde workspaceId deve ser injetado.
// findUnique/findUniqueOrThrow ficam de fora de propósito (chaves únicas
// globais); os repositórios/use cases validam manualmente a pertença.
const WHERE_OPERATIONS = new Set<string>([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
  "upsert",
]);

export type QueryArgs = {
  where?: Record<string, unknown>;
  data?: unknown;
};

// Lógica pura de injeção, extraída para ser testável.
export function applyTenantScoping(
  model: string,
  operation: string,
  args: QueryArgs,
  ctx: TenantContext | undefined,
): void {
  if (!ctx || !TENANT_SCOPED_MODELS.has(model)) return;

  if (WHERE_OPERATIONS.has(operation)) {
    args.where = { ...(args.where ?? {}), workspaceId: ctx.workspaceId };
  }

  if (operation === "create" && args.data && !Array.isArray(args.data)) {
    args.data = { ...(args.data as Record<string, unknown>), workspaceId: ctx.workspaceId };
  } else if (operation === "createMany" && Array.isArray(args.data)) {
    args.data = args.data.map((item) => ({
      ...(item as Record<string, unknown>),
      workspaceId: ctx.workspaceId,
    }));
  } else if (operation === "upsert") {
    const upsertArgs = args as QueryArgs & { create?: unknown; update?: unknown };
    if (upsertArgs.create && !Array.isArray(upsertArgs.create)) {
      upsertArgs.create = { ...(upsertArgs.create as Record<string, unknown>), workspaceId: ctx.workspaceId };
    }
    if (upsertArgs.update && !Array.isArray(upsertArgs.update)) {
      upsertArgs.update = { ...(upsertArgs.update as Record<string, unknown>), workspaceId: ctx.workspaceId };
    }
  }
}

// Safety net: injeta workspaceId automaticamente a partir do AsyncLocalStorage.
export const tenantExtension = Prisma.defineExtension({
  name: "tenant-scoping",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const ctx = getTenantContext();
        applyTenantScoping(model, operation, args as QueryArgs, ctx);
        return query(args);
      },
    },
  },
});
