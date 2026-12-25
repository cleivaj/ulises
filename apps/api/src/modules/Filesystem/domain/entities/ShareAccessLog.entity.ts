import type { ShareAccessAction } from "@ulises/shared";

export class ShareAccessLog {
  constructor(
    public readonly id: string,
    public readonly shareId: string,
    public readonly workspaceId: string,
    public readonly action: ShareAccessAction,
    public readonly entryId: string | null,
    public readonly ipAddress: string | null,
    public readonly userAgent: string | null,
    public readonly createdAt: Date,
  ) {}
}
