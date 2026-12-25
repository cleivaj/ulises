import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { ISessionRepository } from "../../domain/repositories/ISession.repository";
import { splitRefreshToken } from "../refreshToken.util";

@injectable()
export class LogoutUseCase {
  constructor(
    @inject(TOKENS.ISessionRepository)
    private readonly sessionRepository: ISessionRepository,
  ) {}

  async execute(rawRefreshToken?: string | null): Promise<void> {
    const parts = splitRefreshToken(rawRefreshToken);
    if (!parts) return;

    const session = await this.sessionRepository.findById(parts.sessionId);
    if (session?.isActive) {
      session.deactivate();
      await this.sessionRepository.update(session);
    }
  }
}
