import { randomUUID } from "node:crypto";
import { User } from "../../User/domain/entities/User.entity";
import { IJwtService } from "../domain/services/IJwt.service";
import { ISessionRepository } from "../domain/repositories/ISession.repository";
import { Session } from "../domain/entities/Session.entity";
import { hashToken } from "../domain/utils/tokenHash.util";
import { RequestMeta } from "./dtos/Auth.dto";

// Cria sessão + par de tokens (access JWT + refresh opaco `${sessionId}.${secret}`).
export async function issueSession(
  user: User,
  jwtService: IJwtService,
  sessionRepo: ISessionRepository,
  meta: RequestMeta,
): Promise<{ token: string; refreshToken: string }> {
  const token = jwtService.generateToken({ id: user.id, email: user.email });
  const sessionId = randomUUID();
  const secret = jwtService.generateRefreshToken();
  const now = new Date();

  const session = new Session(
    sessionId,
    user.id,
    hashToken(secret),
    true,
    jwtService.getRefreshTokenExpiry(),
    now,
    now,
    meta.ipAddress,
    meta.userAgent,
  );
  await sessionRepo.create(session);

  return { token, refreshToken: `${sessionId}.${secret}` };
}
