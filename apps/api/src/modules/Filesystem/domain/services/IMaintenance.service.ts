export interface MaintenanceResult {
  deletedAuditLogs: number;
  deletedUploadSessions: number;
}

/** Limpeza periódica: retenção de auditoria e sessões de upload expiradas. */
export interface IMaintenanceWorker {
  start(): void;
  stop(): void;
  runOnce(now?: Date): Promise<MaintenanceResult>;
}
