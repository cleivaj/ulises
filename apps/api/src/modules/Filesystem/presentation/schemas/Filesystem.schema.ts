import { z } from "zod";
import { MAX_FILE_SIZE_BYTES, MAX_NAME_LENGTH } from "@ulises/shared";

const Uuid = z.string().uuid();

export const IdParamSchema = z.object({
  id: Uuid,
});

export const ListQuerySchema = z.object({
  parentId: Uuid.optional(),
});

export const SearchQuerySchema = z.object({
  q: z.string().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const CreateFolderSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  parentId: Uuid.nullish(),
});

export const UpdateEntrySchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH).optional(),
  parentId: Uuid.nullish(),
});

export const PresignUploadSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  mimeType: z.string().min(1).max(255),
  size: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
  parentId: Uuid.nullish(),
  fileId: Uuid.nullish(),
});

export const CompleteUploadSchema = z.object({
  uploadId: Uuid,
  sha256: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/, "sha256 must be a 64-character hexadecimal string")
    .optional(),
});
