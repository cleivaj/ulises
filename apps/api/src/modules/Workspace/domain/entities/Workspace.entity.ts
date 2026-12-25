export class Workspace {
  private _name: string;
  private _quotaBytes: number;

  constructor(
    public readonly id: string,
    name: string,
    public readonly slug: string,
    public readonly ownerId: string,
    quotaBytes: number,
    public readonly createdAt: Date,
    private _updatedAt: Date,
  ) {
    this._name = name;
    this._quotaBytes = quotaBytes;
  }

  get name(): string { return this._name; }
  get quotaBytes(): number { return this._quotaBytes; }
  get updatedAt(): Date { return this._updatedAt; }

  public rename(name: string): void {
    this._name = name;
    this._updatedAt = new Date();
  }

  public changeQuota(quotaBytes: number): void {
    this._quotaBytes = quotaBytes;
    this._updatedAt = new Date();
  }
}
