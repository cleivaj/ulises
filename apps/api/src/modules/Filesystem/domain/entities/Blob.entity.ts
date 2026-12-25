export class Blob {
  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    public readonly sha256: string | null,
    public readonly size: number,
    public readonly mimeType: string,
    public readonly storageKey: string,
    public readonly createdAt: Date,
  ) {}
}
