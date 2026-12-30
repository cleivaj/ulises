import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import {
  MAX_FILE_SIZE_BYTES,
  MULTIPART_PART_SIZE_BYTES,
  MULTIPART_SESSION_TTL_SECONDS,
  UPLOAD_URL_TTL_SECONDS,
  type PresignUploadResponseDTO,
} from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { IWorkspaceRepository } from "../../../Workspace/domain/repositories/IWorkspace.repository";
import { WorkspaceNotFoundError } from "../../../Workspace/domain/errors/Workspace.errors";
import { IStorageService } from "../../domain/services/IStorage.service";
import { UploadSession } from "../../domain/entities/UploadSession.entity";
import { validateEntryName } from "../../domain/utils/fileName.util";
import {
  EntryNotFoundError,
  NameAlreadyExistsError,
  NotAFileError,
  NotAFolderError,
  QuotaExceededError,
} from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { toPresignResponse } from "../dtos/Filesystem.dto";
import {
  computeMultipartPartCount,
  isMultipartPartCountSupported,
  resolveUploadMode,
} from "../multipart.helper";

export interface PresignUploadDTO {
  name: string;
  mimeType: string;
  size: number;
  parentId?: string | null;
  fileId?: string | null;
}

@injectable()
export class PresignUploadUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadRepository: IUploadSessionRepository,

    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: PresignUploadDTO): Promise<PresignUploadResponseDTO> {
    const ctx = requireTenantContext();

    if (!Number.isInteger(dto.size) || dto.size <= 0) {
      throw new BadRequestError("File size must be greater than 0");
    }
    if (dto.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestError("File exceeds the maximum allowed size");
    }

    const mimeType = dto.mimeType?.trim() || "application/octet-stream";
    let fileId: string | null = dto.fileId ?? null;
    let parentId: string | null = null;
    let name: string;
    const resolver = await this.accessService.resolver();

    if (fileId) {
      const targetAccess = await resolver.requireActive(fileId, "EDITOR");
      const target = targetAccess.entry;
      if (!target.isFile) throw new NotAFileError();
      parentId = target.parentId;
      name = target.name;
    } else {
      name = validateEntryName(dto.name);
      parentId = dto.parentId ?? null;
      if (parentId) {
        const parentAccess = await resolver.requireActive(parentId, "EDITOR");
        if (!parentAccess.entry.isFolder) throw new NotAFolderError();
      }
      const conflict = await this.fileRepository.findActiveSiblingByName(parentId, name);
      if (conflict) throw new NameAlreadyExistsError(name);
    }

    const workspace = await this.workspaceRepository.findById(ctx.workspaceId);
    if (!workspace) throw new WorkspaceNotFoundError();
    const usage = await this.fileRepository.sumFileSizes();
    if (usage.total + dto.size > workspace.quotaBytes) {
      throw new QuotaExceededError();
    }

    const now = new Date();
    const storageKey = `workspaces/${ctx.workspaceId}/blobs/${randomUUID()}`;
    const mode = resolveUploadMode(dto.size);

    if (mode === "MULTIPART") {
      if (!isMultipartPartCountSupported(dto.size)) {
        throw new BadRequestError("File requires too many multipart parts");
      }
      const partSize = MULTIPART_PART_SIZE_BYTES;
      const totalParts = computeMultipartPartCount(dto.size, partSize);
      const expiresAt = new Date(
        now.getTime() + MULTIPART_SESSION_TTL_SECONDS * 1000,
      );
      const { uploadId: multipartUploadId } = await this.storage.createMultipartUpload(
        storageKey,
        mimeType,
      );

      const session = new UploadSession(
        randomUUID(),
        ctx.workspaceId,
        ctx.userId,
        fileId,
        parentId,
        name,
        mimeType,
        dto.size,
        storageKey,
        "PENDING",
        now,
        expiresAt,
        null,
        "MULTIPART",
        multipartUploadId,
        partSize,
        totalParts,
      );

      try {
        await this.uploadRepository.create(session);
      } catch (error) {
        // Não deixar um multipart órfão no storage se a sessão não foi gravada.
        await this.storage
          .abortMultipartUpload(storageKey, multipartUploadId)
          .catch(() => undefined);
        throw error;
      }

      return toPresignResponse(session, null, "PUT", {});
    }

    const expiresAt = new Date(now.getTime() + UPLOAD_URL_TTL_SECONDS * 1000);
    const session = new UploadSession(
      randomUUID(),
      ctx.workspaceId,
      ctx.userId,
      fileId,
      parentId,
      name,
      mimeType,
      dto.size,
      storageKey,
      "PENDING",
      now,
      expiresAt,
      null,
      "SINGLE",
      null,
      null,
      null,
    );

    const presigned = await this.storage.createUploadUrl(storageKey, mimeType);
    await this.uploadRepository.create(session);

    return toPresignResponse(session, presigned.url, presigned.method, presigned.headers);
  }
}
