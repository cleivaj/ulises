import { inject, injectable } from "tsyringe";
import { randomUUID } from "node:crypto";
import type { FileAccessRole, FileEntryDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IFileVersionRepository } from "../../domain/repositories/IFileVersion.repository";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { IThumbnailNotifier } from "../../domain/services/IThumbnail.service";
import { Blob } from "../../domain/entities/Blob.entity";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { FileVersion } from "../../domain/entities/FileVersion.entity";
import { isSha256Hex } from "../../domain/utils/fileName.util";
import {
  EntryNotFoundError,
  NameAlreadyExistsError,
  NotAFileError,
  UploadExpiredError,
  UploadIncompleteError,
  UploadSessionNotFoundError,
} from "../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../FileAccess.service";
import { toFileEntryResponse } from "../dtos/Filesystem.dto";
import { validateMultipartParts } from "../multipart.helper";
import { isThumbnailableMedia } from "../thumbnail.helper";

export interface CompleteUploadDTO {
  uploadId: string;
  sha256?: string;
}

@injectable()
export class CompleteUploadUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IFileVersionRepository)
    private readonly versionRepository: IFileVersionRepository,

    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadRepository: IUploadSessionRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,

    @inject(TOKENS.IThumbnailNotifier)
    private readonly thumbnailNotifier: IThumbnailNotifier,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: CompleteUploadDTO): Promise<FileEntryDTO> {
    const ctx = requireTenantContext();

    const session = await this.uploadRepository.findById(dto.uploadId);
    if (!session || !session.isPending() || session.userId !== ctx.userId) {
      throw new UploadSessionNotFoundError();
    }
    if (session.isExpired()) throw new UploadExpiredError();

    const resolver = await this.accessService.resolver();
    let newOwnerId = ctx.userId;
    let resultAccessRole: FileAccessRole = "OWNER";
    if (session.fileId) {
      const targetAccess = await resolver.requireActive(session.fileId, "EDITOR");
      resultAccessRole = targetAccess.role;
    } else if (session.parentId) {
      const parentAccess = await resolver.requireActive(session.parentId, "EDITOR");
      newOwnerId = parentAccess.root.ownerId;
      resultAccessRole = parentAccess.role;
    }

    let sha256: string | null = null;
    if (dto.sha256) {
      if (!isSha256Hex(dto.sha256)) {
        throw new BadRequestError("sha256 must be a 64-character hexadecimal string");
      }
      sha256 = dto.sha256.toLowerCase();
    }

    // Multipart: valida as partes presentes no storage e só então as junta
    // num único objeto. Se faltar alguma parte a sessão fica PENDING e o
    // cliente pode subir as partes em falta e repetir o complete.
    if (session.isMultipart()) {
      const multipartUploadId = session.multipartUploadId;
      if (!multipartUploadId || !session.partSize || !session.totalParts) {
        throw new UploadIncompleteError("Multipart upload is missing part metadata");
      }
      const storedParts = await this.storage.listMultipartParts(
        session.storageKey,
        multipartUploadId,
      );
      const validation = validateMultipartParts(storedParts, {
        totalParts: session.totalParts,
        partSize: session.partSize,
        totalSize: session.size,
      });
      if (!validation.ok) throw new UploadIncompleteError(validation.message);
      await this.storage.completeMultipartUpload(
        session.storageKey,
        multipartUploadId,
        validation.parts,
      );
    }

    const objectInfo = await this.storage.head(session.storageKey);
    if (!objectInfo) {
      throw new UploadIncompleteError("Uploaded object was not found in storage");
    }
    if (objectInfo.size !== session.size) {
      throw new UploadIncompleteError(
        `Uploaded size (${objectInfo.size}) does not match declared size (${session.size})`,
      );
    }

    // Dedupe opcional: se o cliente enviou sha256 e o workspace já tem este
    // conteúdo, reutiliza o blob existente e descarta o objeto acabado de subir.
    const existingBlob = sha256
      ? await this.blobRepository.findBySha256(ctx.workspaceId, sha256)
      : null;
    const duplicateStorageKey = existingBlob ? session.storageKey : null;
    let committedBlobId: string | null = null;

    const entry = await withTransaction(async () => {
      const blob =
        existingBlob ??
        (await this.blobRepository.create(
          new Blob(
            randomUUID(),
            ctx.workspaceId,
            sha256,
            session.size,
            session.mimeType,
            session.storageKey,
            new Date(),
            isThumbnailableMedia(session.mimeType) ? "PENDING" : "NONE",
          ),
        ));
      committedBlobId = blob.id;

      const now = new Date();
      let result: FileEntry;

      if (session.fileId) {
        const target = await this.fileRepository.findActiveById(session.fileId);
        if (!target) throw new EntryNotFoundError();
        if (!target.isFile) throw new NotAFileError();

        const nextVersion = target.version + 1;
        target.setContent({
          blobId: blob.id,
          size: session.size,
          mimeType: session.mimeType,
          version: nextVersion,
        });
        result = await this.fileRepository.update(target);
        await this.versionRepository.create(
          new FileVersion(randomUUID(), result.id, blob.id, nextVersion, ctx.userId, now),
        );
      } else {
        if (session.parentId) {
          const parent = await this.fileRepository.findActiveById(session.parentId);
          if (!parent || !parent.isFolder) {
            throw new EntryNotFoundError("Parent folder not found");
          }
        }
        const conflict = await this.fileRepository.findActiveSiblingByName(
          session.parentId,
          session.name,
        );
        if (conflict) throw new NameAlreadyExistsError(session.name);

        result = await this.fileRepository.create(
          new FileEntry(
            randomUUID(),
            ctx.workspaceId,
            session.parentId,
            session.name,
            "FILE",
            session.mimeType,
            session.size,
            blob.id,
            1,
            null,
            newOwnerId,
            now,
            now,
          ),
        );
        await this.versionRepository.create(
          new FileVersion(randomUUID(), result.id, blob.id, 1, ctx.userId, now),
        );
      }

      session.complete(now);
      await this.uploadRepository.update(session);
      return result;
    });

    if (duplicateStorageKey) {
      await this.storage.delete(duplicateStorageKey).catch(() => undefined);
    }

    // Imagens: acorda o worker de thumbnails (o blob já ficou PENDING na BD;
    // dedupe de um blob NONE também passa a PENDING).
    if (committedBlobId && isThumbnailableMedia(session.mimeType)) {
      await this.blobRepository
        .ensureThumbnailPending(committedBlobId)
        .catch(() => undefined);
      this.thumbnailNotifier.notify();
    }

    return toFileEntryResponse(entry, { accessRole: resultAccessRole });
  }
}
