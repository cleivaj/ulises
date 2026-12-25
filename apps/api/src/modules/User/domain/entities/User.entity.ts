export class User {
  constructor(
    public readonly id: string,
    public readonly email: string,
    private _name: string,
    private _passwordHash: string,
    public readonly createdAt: Date,
    private _updatedAt: Date,
  ) {}

  get name(): string { return this._name; }
  get passwordHash(): string { return this._passwordHash; }
  get updatedAt(): Date { return this._updatedAt; }

  public rename(name: string): void {
    this._name = name;
    this._updatedAt = new Date();
  }

  public changePasswordHash(hash: string): void {
    this._passwordHash = hash;
    this._updatedAt = new Date();
  }
}
