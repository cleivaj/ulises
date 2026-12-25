import { ShareAccessLog } from "../entities/ShareAccessLog.entity";

export interface IShareAccessLogRepository {
  create(log: ShareAccessLog): Promise<ShareAccessLog>;
  findByShareId(shareId: string, limit: number): Promise<ShareAccessLog[]>;
  /** Remove eventos de auditoria anteriores a `cutoff` (política de retenção). */
  deleteOlderThan(cutoff: Date): Promise<number>;
}
