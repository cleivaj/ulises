import { z } from "zod";
import {
  FILE_KINDS,
  FOLDER_SHARE_ROLES,
  MAX_FILE_SIZE_BYTES,
  MAX_NAME_LENGTH,
  MAX_SHARE_DOWNLOADS,
  MAX_SHARE_EXPIRY_HOURS,
  MULTIPART_MAX_PARTS,
  MULTIPART_PRESIGN_BATCH_MAX,
  SEARCH_SORTS,
  SORT_ORDERS,
} from "@ulises/shared";

const Uuid = z.string().uuid();

export const IdParamSchema = z.object({
  id: Uuid,
});

export const ShareIdParamSchema = z.object({
  id: Uuid,
  shareId: Uuid,
});

export const ListQuerySchema = z.object({
  parentId: Uuid.optional(),
});

const IsoDateString = z
  .string()
  .min(10)
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), "must be a valid ISO-8601 date");

export const SearchQuerySchema = z.object({
  q: z.string().min(1).max(200),
  kind: z.enum(FILE_KINDS).optional(),
  mime: z.string().trim().min(1).max(100).optional(),
  modifiedAfter: IsoDateString.optional(),
  modifiedBefore: IsoDateString.optional(),
  sort: z.enum(SEARCH_SORTS).optional(),
  order: z.enum(SORT_ORDERS).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const CreateFolderSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  parentId: Uuid.nullish(),
});

export const UpdateEntrySchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH).optional(),
  parentId: Uuid.nullish(),
});

export const CopyEntrySchema = z.object({
  parentId: Uuid.nullish(),
});

export const PresignUploadSchema = z.object({
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  mimeType: z.string().min(1).max(255),
  size: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
  parentId: Uuid.nullish(),
  fileId: Uuid.nullish(),
});

export const UploadIdParamSchema = z.object({
  uploadId: Uuid,
});

export const UploadPartParamSchema = z.object({
  uploadId: Uuid,
  partNumber: z.coerce.number().int().min(1).max(MULTIPART_MAX_PARTS),
});

export const PresignUploadPartsSchema = z.object({
  partNumbers: z
    .array(z.number().int().min(1).max(MULTIPART_MAX_PARTS))
    .min(1)
    .max(MULTIPART_PRESIGN_BATCH_MAX),
});

export const SetFolderShareSchema = z.object({
  userId: Uuid,
  role: z.enum(FOLDER_SHARE_ROLES),
});

export const FolderShareUserParamsSchema = z.object({
  id: Uuid,
  userId: Uuid,
});

export const CompleteUploadSchema = z.object({
  uploadId: Uuid,
  sha256: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/, "sha256 must be a 64-character hexadecimal string")
    .optional(),
});

export const CreateShareLinkSchema = z.object({
  expiresInHours: z
    .number()
    .int()
    .min(1)
    .max(MAX_SHARE_EXPIRY_HOURS)
    .nullable()
    .optional(),
  password: z.string().min(4).max(128).optional(),
  allowDownload: z.boolean().optional(),
  maxDownloads: z
    .number()
    .int()
    .min(1)
    .max(MAX_SHARE_DOWNLOADS)
    .nullable()
    .optional(),
});

export const ShareEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const ShareTokenParamSchema = z.object({
  token: z.string().min(16).max(200),
});

export const UnlockShareSchema = z.object({
  password: z.string().min(1).max(128).optional(),
});

export const PublicShareQuerySchema = z.object({
  parentId: Uuid.optional(),
  entryId: Uuid.optional(),
});
