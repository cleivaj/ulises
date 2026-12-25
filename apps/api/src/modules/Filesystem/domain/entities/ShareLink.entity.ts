export class ShareLink {
  private _revokedAt: Date | null;
  private _accessCount: number;
  private _lastAccessedAt: Date | null;

  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    public readonly entryId: string,
    public readonly tokenHash: string,
    public readonly passwordHash: string | null,
    public readonly createdBy: string,
    public readonly expiresAt: Date | null,
    revokedAt: Date | null,
    accessCount: number,
    lastAccessedAt: Date | null,
    public readonly createdAt: Date,
  ) {
    this._revokedAt = revokedAt;
    this._accessCount = accessCount;
    this._lastAccessedAt = lastAccessedAt;
  }

  get revokedAt(): Date | null {
    return this._revokedAt;
  }

  get accessCount(): number {
    return this._accessCount;
  }

  get lastAccessedAt(): Date | null {
    return this._lastAccessedAt;
  }

  get isProtected(): boolean {
    return this.passwordHash !== null;
  }

  public isRevoked(): boolean {
    return this._revokedAt !== null;
  }

  public isExpired(now: Date = new Date()): boolean {
    return this.expiresAt !== null && now.getTime() >= this.expiresAt.getTime();
  }

  public isActive(now: Date = new Date()): boolean {
    return !this.isRevoked() && !this.isExpired(now);
  }

  public revoke(at: Date): void {
    this._revokedAt ??= at;
  }

  public recordAccess(at: Date): void {
    this._accessCount += 1;
    this._lastAccessedAt = at;
  }
}
