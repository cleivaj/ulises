export class ShareLink {
  private _revokedAt: Date | null;
  private _accessCount: number;
  private _lastAccessedAt: Date | null;
  private _downloadCount: number;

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
    public readonly allowDownload: boolean = true,
    public readonly maxDownloads: number | null = null,
    downloadCount: number = 0,
  ) {
    this._revokedAt = revokedAt;
    this._accessCount = accessCount;
    this._lastAccessedAt = lastAccessedAt;
    this._downloadCount = downloadCount;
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

  get downloadCount(): number {
    return this._downloadCount;
  }

  get isProtected(): boolean {
    return this.passwordHash !== null;
  }

  /** null = ilimitado; 0 = limite atingido. */
  get downloadsRemaining(): number | null {
    if (this.maxDownloads === null) return null;
    return Math.max(0, this.maxDownloads - this._downloadCount);
  }

  public canDownload(): boolean {
    return this.allowDownload && (this.maxDownloads === null || this._downloadCount < this.maxDownloads);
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

  public recordDownload(): void {
    this._downloadCount += 1;
  }
}
