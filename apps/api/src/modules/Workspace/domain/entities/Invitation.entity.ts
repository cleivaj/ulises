import type { InvitationStatus, WorkspaceRole } from "@ulises/shared";

export class Invitation {
  private _acceptedAt: Date | null;
  private _acceptedBy: string | null;
  private _revokedAt: Date | null;

  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    public readonly email: string,
    public readonly role: WorkspaceRole,
    public readonly tokenHash: string,
    public readonly invitedBy: string,
    public readonly expiresAt: Date,
    acceptedAt: Date | null,
    acceptedBy: string | null,
    revokedAt: Date | null,
    public readonly createdAt: Date,
  ) {
    this._acceptedAt = acceptedAt;
    this._acceptedBy = acceptedBy;
    this._revokedAt = revokedAt;
  }

  get acceptedAt(): Date | null {
    return this._acceptedAt;
  }

  get acceptedBy(): string | null {
    return this._acceptedBy;
  }

  get revokedAt(): Date | null {
    return this._revokedAt;
  }

  public status(now: Date = new Date()): InvitationStatus {
    if (this._acceptedAt) return "ACCEPTED";
    if (this._revokedAt) return "REVOKED";
    if (now.getTime() >= this.expiresAt.getTime()) return "EXPIRED";
    return "PENDING";
  }

  public isPending(now: Date = new Date()): boolean {
    return this.status(now) === "PENDING";
  }

  public accept(userId: string, at: Date): void {
    this._acceptedAt = at;
    this._acceptedBy = userId;
  }

  public revoke(at: Date): void {
    this._revokedAt = at;
  }
}
