import type { AuthPayloadDTO } from "@ulises/shared";
import { User } from "../../../User/domain/entities/User.entity";
import { toUserResponse } from "../../../User/application/dtos/User.dto";

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export function toAuthResponse(
  user: User,
  token: string,
  refreshToken: string,
): AuthPayloadDTO {
  return {
    token,
    refreshToken,
    user: toUserResponse(user),
  };
}
