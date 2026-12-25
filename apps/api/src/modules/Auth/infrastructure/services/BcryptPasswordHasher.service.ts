import bcrypt from "bcryptjs";
import { injectable } from "tsyringe";
import { IPasswordHasher } from "../../domain/services/IPasswordHasher.service";

const SALT_ROUNDS = 12;

@injectable()
export class BcryptPasswordHasher implements IPasswordHasher {
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, SALT_ROUNDS);
  }

  compare(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
