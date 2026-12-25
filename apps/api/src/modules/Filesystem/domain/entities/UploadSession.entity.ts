import type { UploadMode, UploadStatus } from "@ulises/shared";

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
    public readonly uploadMode: UploadMode = "SINGLE",
    public readonly multipartUploadId: string | null = null,
    public readonly partSize: number | null = null,
    public readonly totalParts: number | null = null,
  ) {
    this._status = status;
    this._completedAt = completedAt;
  }

  get status(): UploadStatus { return this._status; }
  get completedAt(): Date | null { return this._completedAt; }

  public isPending(): boolean {
    return this._status === "PENDING";
  }

  public isMultipart(): boolean {
    return this.uploadMode === "MULTIPART";
  }

  public isExpired(now: Date = new Date()): boolean {
    return now.getTime() > this.expiresAt.getTime();
  }

  public complete(at: Date): void {
    this._status = "COMPLETED";
    this._completedAt = at;
  }

  public cancel(): void {
    this._status = "CANCELLED";
  }
}
