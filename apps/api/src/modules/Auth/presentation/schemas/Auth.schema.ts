import { z } from "zod";

export const RegisterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email(),
  password: z.string().min(8).max(128),
  workspaceName: z.string().trim().min(1).max(80).optional(),
  inviteToken: z.string().min(16).max(200).optional(),
});

export const LoginSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(128),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

export const LogoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});
