import { RequestHandler } from "express";
import { container } from "tsyringe";
import { TOKENS } from "../container/tokens";
import { tenantStorage } from "../context/tenant.context";
import { WorkspaceContextError } from "../errors/http.errors";
import { InvalidAccessTokenError } from "../../modules/Auth/domain/errors/Auth.errors";
import { IWorkspaceMemberRepository } from "../../modules/Workspace/domain/repositories/IWorkspaceMember.repository";

function resolveWorkspaceId(req: Parameters<RequestHandler>[0]): string | undefined {
  const fromParams = req.params?.workspaceId;
  if (typeof fromParams === "string" && fromParams) return fromParams;

  const fromHeader = req.header("x-workspace-id");
  if (fromHeader) return fromHeader;

  const fromQuery = req.query?.workspaceId;
  if (typeof fromQuery === "string" && fromQuery) return fromQuery;

  return undefined;
}

/**
 * Exige contexto de workspace: valida a membership do utilizador e abre o
 * AsyncLocalStorage usado pelo tenantExtension do Prisma.
 *
 * Precedência do workspaceId: `:workspaceId` no path > header `X-Workspace-Id`
 * > query `?workspaceId=`.
 */
export const requireWorkspace: RequestHandler = async (req, _res, next) => {
  try {
    if (!req.user) throw new InvalidAccessTokenError();

    const workspaceId = resolveWorkspaceId(req);
    if (!workspaceId) {
      throw new WorkspaceContextError(
        "Workspace context required (use X-Workspace-Id header or :workspaceId param)",
      );
    }

    const memberRepo = container.resolve<IWorkspaceMemberRepository>(
      TOKENS.IWorkspaceMemberRepository,
    );
    const membership = await memberRepo.findByWorkspaceAndUser(workspaceId, req.user.id);
    if (!membership) {
      throw new WorkspaceContextError("You are not a member of this workspace");
    }

    const ctx = {
      workspaceId,
      userId: req.user.id,
      role: membership.role,
    };
    req.workspace = ctx;
    req.tenantContext = ctx;

    // O handler (async) herda o contexto ALS aberto aqui.
    tenantStorage.run(ctx, () => next());
  } catch (error) {
    next(error);
  }
};
