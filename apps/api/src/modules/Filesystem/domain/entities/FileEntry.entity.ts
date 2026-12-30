import type { FileKind } from "@ulises/shared";

export class FileEntry {
  constructor(
    public readonly id: string,
    public readonly workspaceId: string,
    private _parentId: string | null,
    private _name: string,
    public readonly kind: FileKind,
    private _mimeType: string | null,
    private _size: number,
    private _blobId: string | null,
    private _version: number,
    private _deletedAt: Date | null,
    private _ownerId: string,
    public readonly createdAt: Date,
    private _updatedAt: Date,
  ) {}

  get parentId(): string | null { return this._parentId; }
  get name(): string { return this._name; }
  get mimeType(): string | null { return this._mimeType; }
  get size(): number { return this._size; }
  get blobId(): string | null { return this._blobId; }
  get version(): number { return this._version; }
  get deletedAt(): Date | null { return this._deletedAt; }
  get updatedAt(): Date { return this._updatedAt; }
  get ownerId(): string { return this._ownerId; }

  public setOwner(ownerId: string): void {
    this._ownerId = ownerId;
  }

  get isFolder(): boolean { return this.kind === "FOLDER"; }
  get isFile(): boolean { return this.kind === "FILE"; }
  get isTrashed(): boolean { return this._deletedAt !== null; }

  private touch(): void {
    this._updatedAt = new Date();
  }

  public rename(name: string): void {
    this._name = name;
    this.touch();
  }

  public moveTo(parentId: string | null): void {
    this._parentId = parentId;
    this.touch();
  }

  public markTrashed(at: Date): void {
    this._deletedAt ??= at;
    this._updatedAt = at;
  }

  public restore(): void {
    this._deletedAt = null;
    this.touch();
  }

  public setContent(params: {
    blobId: string;
    size: number;
    mimeType: string;
    version: number;
  }): void {
    this._blobId = params.blobId;
    this._size = params.size;
    this._mimeType = params.mimeType;
    this._version = params.version;
    this.touch();
  }
}
