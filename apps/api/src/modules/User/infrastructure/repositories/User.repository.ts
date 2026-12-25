import { injectable } from "tsyringe";
import { IUserRepository } from "../../domain/repositories/IUser.repository";
import { User } from "../../domain/entities/User.entity";
import { prisma } from "../../../../lib/prisma";
import { User as PrismaUser } from "../../../../generated/prisma";

@injectable()
export class UserRepository implements IUserRepository {
  async create(user: User): Promise<User> {
    const created = await prisma.user.create({
      data: {
        id: user.id,
        email: user.email,
        name: user.name,
        passwordHash: user.passwordHash,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
    return this.toDomain(created);
  }

  async update(user: User): Promise<User> {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: user.name,
        passwordHash: user.passwordHash,
        updatedAt: user.updatedAt,
      },
    });
    return this.toDomain(updated);
  }

  async findById(id: string): Promise<User | null> {
    const found = await prisma.user.findUnique({ where: { id } });
    return found ? this.toDomain(found) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const found = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    return found ? this.toDomain(found) : null;
  }

  private toDomain(data: PrismaUser): User {
    return new User(
      data.id,
      data.email,
      data.name,
      data.passwordHash,
      data.createdAt,
      data.updatedAt,
    );
  }
}
