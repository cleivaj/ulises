import type { ThumbnailStatus } from "@ulises/shared";

export class Blob {
  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    public readonly sha256: string | null,
    public readonly size: number,
    public readonly mimeType: string,
    public readonly storageKey: string,
    public readonly createdAt: Date,
    public readonly thumbnailStatus: ThumbnailStatus = "NONE",
    public readonly thumbnailKey: string | null = null,
    public readonly thumbnailMimeType: string | null = null,
    public readonly thumbnailWidth: number | null = null,
    public readonly thumbnailHeight: number | null = null,
    public readonly thumbnailAttempts: number = 0,
    public readonly thumbnailError: string | null = null,
  ) {}
}
