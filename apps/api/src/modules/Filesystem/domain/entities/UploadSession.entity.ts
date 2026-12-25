import type { UploadStatus } from "@ulises/shared";

export class UploadSession {
  private _status: UploadStatus;
  private _completedAt: Date | null;

  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    public readonly userId: string,
    public readonly fileId: string | null,
    public readonly parentId: string | null,
    public readonly name: string,
    public readonly mimeType: string,
    public readonly size: number,
    public readonly storageKey: string,
    status: UploadStatus,
    public readonly createdAt: Date,
    public readonly expiresAt: Date,
    completedAt: Date | null = null,
  ) {
    this._status = status;
    this._completedAt = completedAt;
  }

  get status(): UploadStatus { return this._status; }
  get completedAt(): Date | null { return this._completedAt; }

  public isPending(): boolean {
    return this._status === "PENDING";
  }

  public isExpired(): boolean {
    return Date.now() > this.expiresAt.getTime();
  }

  public complete(at: Date): void {
    this._status = "COMPLETED";
    this._completedAt = at;
  }

  public cancel(): void {
    this._status = "CANCELLED";
  }
}
