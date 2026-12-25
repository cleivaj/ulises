import jwt, { SignOptions } from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { injectable } from "tsyringe";
import { IJwtService, JwtPayload } from "../../domain/services/IJwt.service";
import { InvalidAccessTokenError } from "../../domain/errors/Auth.errors";
import { ACCESS_TOKEN_TTL_MS, REFRESH_TOKEN_TTL_MS } from "../../auth.constants";

@injectable()
export class JwtService implements IJwtService {
  private readonly secret: string;

  constructor() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error("JWT_SECRET not configured");
    }
    this.secret = secret;
  }

  generateToken(payload: JwtPayload): string {
    return jwt.sign(payload, this.secret, {
      expiresIn: ACCESS_TOKEN_TTL_MS / 1000,
    } as SignOptions);
  }

  generateRefreshToken(): string {
    return randomBytes(64).toString("hex");
  }

  getRefreshTokenExpiry(): Date {
    return new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  }

  verifyToken(token: string): JwtPayload {
    try {
      const decoded = jwt.verify(token, this.secret) as JwtPayload;
      if (!decoded.id || !decoded.email) throw new Error("Malformed token");
      return { id: decoded.id, email: decoded.email };
    } catch {
      throw new InvalidAccessTokenError();
    }
  }
}
