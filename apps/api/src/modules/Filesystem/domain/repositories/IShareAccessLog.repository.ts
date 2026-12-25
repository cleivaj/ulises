import { ShareAccessLog } from "../entities/ShareAccessLog.entity";

export interface IShareAccessLogRepository {
  create(log: ShareAccessLog): Promise<ShareAccessLog>;
  findByShareId(shareId: string, limit: number): Promise<ShareAccessLog[]>;
}
