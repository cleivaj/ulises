export interface JwtPayload {
  id: string;
  email: string;
}

export interface IJwtService {
  generateToken(payload: JwtPayload): string;
  generateRefreshToken(): string;
  getRefreshTokenExpiry(): Date;
  verifyToken(token: string): JwtPayload;
}
