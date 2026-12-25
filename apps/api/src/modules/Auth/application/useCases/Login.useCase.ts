import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type { AuthPayloadDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { IPasswordHasher } from "../../domain/services/IPasswordHasher.service";
import { IJwtService } from "../../domain/services/IJwt.service";
import { ISessionRepository } from "../../domain/repositories/ISession.repository";
import { InvalidCredentialsError } from "../../domain/errors/Auth.errors";
import { RequestMeta, toAuthResponse } from "../dtos/Auth.dto";
import { issueSession } from "../session.helper";

// Hash dummy para uniformizar o tempo de resposta quando o email não existe
// (mitiga enumeração de utilizadores por timing).
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(randomUUID(), 12);

export interface LoginDTO {
  email: string;
  password: string;
}

@injectable()
export class LoginUseCase {
  constructor(
    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,

    @inject(TOKENS.IPasswordHasher)
    private readonly passwordHasher: IPasswordHasher,

    @inject(TOKENS.IJwtService)
    private readonly jwtService: IJwtService,

    @inject(TOKENS.ISessionRepository)
    private readonly sessionRepository: ISessionRepository,
  ) {}

  async execute(dto: LoginDTO, meta: RequestMeta = {}): Promise<AuthPayloadDTO> {
    const user = await this.userRepository.findByEmail(dto.email.trim().toLowerCase());
    const valid = await this.passwordHasher.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || !valid) throw new InvalidCredentialsError();

    const tokens = await issueSession(user, this.jwtService, this.sessionRepository, meta);
    return toAuthResponse(user, tokens.token, tokens.refreshToken);
  }
}
