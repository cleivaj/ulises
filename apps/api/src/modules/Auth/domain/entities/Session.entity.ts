export class Session {
  private _isActive: boolean;
  private _refreshTokenHash: string;
  private _lastUsedAt: Date;

  constructor(
    public readonly id: string,
    public readonly userId: string,
    refreshTokenHash: string,
    isActive: boolean,
    public readonly expiresAt: Date,
    public readonly createdAt: Date,
    lastUsedAt: Date,
    public readonly ipAddress?: string,
    public readonly userAgent?: string,
  ) {
    this._refreshTokenHash = refreshTokenHash;
    this._isActive = isActive;
    this._lastUsedAt = lastUsedAt;
  }

  get refreshTokenHash(): string { return this._refreshTokenHash; }
  get isActive(): boolean { return this._isActive; }
  get lastUsedAt(): Date { return this._lastUsedAt; }

  public hasExpired(): boolean {
    return Date.now() > this.expiresAt.getTime();
  }

  public deactivate(): void {
    this._isActive = false;
    this._lastUsedAt = new Date();
  }

  // Rotação do refresh token: mantém a mesma sessão e expiração original.
  public rotate(newRefreshTokenHash: string): void {
    this._refreshTokenHash = newRefreshTokenHash;
    this._lastUsedAt = new Date();
  }

  public use(): void {
    this._lastUsedAt = new Date();
  }
}
