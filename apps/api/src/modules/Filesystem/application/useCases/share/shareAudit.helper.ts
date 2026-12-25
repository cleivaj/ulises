import { randomUUID } from "node:crypto";
import type { ShareAccessAction } from "@ulises/shared";
import { IShareAccessLogRepository } from "../../../domain/repositories/IShareAccessLog.repository";
import { ShareAccessLog } from "../../../domain/entities/ShareAccessLog.entity";
import { ShareLink } from "../../../domain/entities/ShareLink.entity";

export interface ShareRequestContext {
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Registo de auditoria best-effort: uma falha a escrever o log nunca deve
 * impedir o acesso público legítimo ao link.
 */
export async function logShareAccess(
  repository: IShareAccessLogRepository,
  params: {
    share: ShareLink;
    action: ShareAccessAction;
    entryId?: string | null;
    context?: ShareRequestContext;
  },
): Promise<void> {
  const userAgent = params.context?.userAgent
    ? params.context.userAgent.slice(0, 300)
    : null;
  const ipAddress = params.context?.ipAddress ?? null;
  const log = new ShareAccessLog(
    randomUUID(),
    params.share.id,
    params.share.workspaceId,
    params.action,
    params.entryId ?? null,
    ipAddress,
    userAgent,
    new Date(),
  );
  try {
    await repository.create(log);
  } catch {
    // auditoria é best-effort
  }
}
