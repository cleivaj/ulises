export class FileVersion {
  constructor(
    public readonly id: string,
    public readonly fileId: string,
    public readonly blobId: string,
    public readonly version: number,
    public readonly createdBy: string,
    public readonly createdAt: Date,
  ) {}
}
