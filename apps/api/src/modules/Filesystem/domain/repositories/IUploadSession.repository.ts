import { UploadSession } from "../entities/UploadSession.entity";

export interface IUploadSessionRepository {
  create(session: UploadSession): Promise<UploadSession>;
  update(session: UploadSession): Promise<UploadSession>;
  findById(id: string): Promise<UploadSession | null>;
}
