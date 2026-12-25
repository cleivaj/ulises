import type { UserDTO } from "@ulises/shared";
import { User } from "../../domain/entities/User.entity";

export function toUserResponse(user: User): UserDTO {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt.toISOString(),
  };
}
