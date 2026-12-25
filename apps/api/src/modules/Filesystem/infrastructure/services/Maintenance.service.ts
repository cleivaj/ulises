import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { logger } from "../../../../shared/utils/logger.util";
import { readDaysEnv, resolveRetentionCutoff } from "../../../../shared/utils/retention.util";
import { IShareAccessLogRepository } from "../../domain/repositories/IShareAccessLog.repository";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import {
  IMaintenanceWorker,
  MaintenanceResult,
} from "../../domain/services/IMaintenance.service";

const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_AUDIT_RETENTION_DAYS = 90;
const DEFAULT_UPLOAD_SESSION_RETENTION_DAYS = 7;

/**
 * Tarefas de manutenção periódicas (corre na API e/ou no worker dedicado):
 *  - apaga ShareAccessLog com mais de AUDIT_RETENTION_DAYS (0 desliga);
 *  - apaga UploadSession PENDING expiradas há mais de
 *    UPLOAD_SESSION_RETENTION_DAYS (0 desliga) — os objetos multipart órfãos
 *    ficam a cargo da lifecycle rule do bucket.
 * Pode correr em várias instâncias em simultâneo: os DELETE são idempotentes.
 */
@injectable()
export class MaintenanceService implements IMaintenanceWorker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @inject(TOKENS.IShareAccessLogRepository)
    private readonly accessLogRepository: IShareAccessLogRepository,

    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadSessionRepository: IUploadSessionRepository,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce().catch((error) => {
        logger.error("Maintenance run failed", error);
      });
    }, CLEANUP_INTERVAL_MS);
    void this.runOnce().catch((error) => {
      logger.error("Initial maintenance run failed", error);
    });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(now: Date = new Date()): Promise<MaintenanceResult> {
    if (this.running) return { deletedAuditLogs: 0, deletedUploadSessions: 0 };
    this.running = true;
    try {
      const auditDays = readDaysEnv("AUDIT_RETENTION_DAYS", DEFAULT_AUDIT_RETENTION_DAYS);
      const uploadDays = readDaysEnv(
        "UPLOAD_SESSION_RETENTION_DAYS",
        DEFAULT_UPLOAD_SESSION_RETENTION_DAYS,
      );
      const auditCutoff = resolveRetentionCutoff(auditDays, now);
      const uploadCutoff = resolveRetentionCutoff(uploadDays, now);

      const deletedAuditLogs = auditCutoff
        ? await this.accessLogRepository.deleteOlderThan(auditCutoff)
        : 0;
      const deletedUploadSessions = uploadCutoff
        ? await this.uploadSessionRepository.deleteExpiredPending(uploadCutoff)
        : 0;

      if (deletedAuditLogs > 0 || deletedUploadSessions > 0) {
        logger.info("Maintenance cleanup completed", {
          deletedAuditLogs,
          deletedUploadSessions,
          auditRetentionDays: auditDays,
          uploadSessionRetentionDays: uploadDays,
        });
      }
      return { deletedAuditLogs, deletedUploadSessions };
    } finally {
      this.running = false;
    }
  }
}
