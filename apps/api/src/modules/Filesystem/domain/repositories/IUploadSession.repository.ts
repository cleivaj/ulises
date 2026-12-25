import { UploadSession } from "../entities/UploadSession.entity";

export interface IUploadSessionRepository {
  create(session: UploadSession): Promise<UploadSession>;
  update(session: UploadSession): Promise<UploadSession>;
  findById(id: string): Promise<UploadSession | null>;
  /** Remove sessões PENDING expiradas antes de `before` (limpeza de metadados). */
  deleteExpiredPending(before: Date): Promise<number>;
}
