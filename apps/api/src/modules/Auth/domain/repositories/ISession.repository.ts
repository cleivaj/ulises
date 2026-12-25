import { Session } from "../entities/Session.entity";

export interface ISessionRepository {
  create(session: Session): Promise<Session>;
  update(session: Session): Promise<Session>;
  findById(id: string): Promise<Session | null>;
  deactivateAllByUserId(userId: string): Promise<number>;
}
