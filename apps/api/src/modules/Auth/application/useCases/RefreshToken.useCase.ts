import { inject, injectable } from "tsyringe";
import type { AuthPayloadDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { ISessionRepository } from "../../domain/repositories/ISession.repository";
import { IJwtService } from "../../domain/services/IJwt.service";
import { InvalidRefreshTokenError } from "../../domain/errors/Auth.errors";
import { hashToken, isTokenHashMatch } from "../../domain/utils/tokenHash.util";
import { splitRefreshToken } from "../refreshToken.util";
import { toAuthResponse } from "../dtos/Auth.dto";

@injectable()
export class RefreshTokenUseCase {
  constructor(
    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,

    @inject(TOKENS.ISessionRepository)
    private readonly sessionRepository: ISessionRepository,

    @inject(TOKENS.IJwtService)
    private readonly jwtService: IJwtService,
  ) {}

  async execute(rawRefreshToken: string): Promise<AuthPayloadDTO> {
    const parts = splitRefreshToken(rawRefreshToken);
    if (!parts) throw new InvalidRefreshTokenError();

    const session = await this.sessionRepository.findById(parts.sessionId);
    if (!session?.isActive || session.hasExpired()) throw new InvalidRefreshTokenError();

    if (!isTokenHashMatch(parts.secret, session.refreshTokenHash)) {
      // Reutilização de um token já rodado → revoga a sessão inteira.
      session.deactivate();
      await this.sessionRepository.update(session);
      throw new InvalidRefreshTokenError();
    }

    const user = await this.userRepository.findById(session.userId);
    if (!user) throw new InvalidRefreshTokenError();

    const newSecret = this.jwtService.generateRefreshToken();
    session.rotate(hashToken(newSecret));
    await this.sessionRepository.update(session);

    const token = this.jwtService.generateToken({ id: user.id, email: user.email });
    return toAuthResponse(user, token, `${session.id}.${newSecret}`);
  }
}
