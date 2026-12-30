import { tenantStorage } from "../../../../shared/context/tenant.context";
import { UploadContentUseCase } from "../useCases/UploadContent.useCase";
import { UploadSession } from "../../domain/entities/UploadSession.entity";
import type { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import type { IStorageService } from "../../domain/services/IStorage.service";

const ctx = { workspaceId: "ws-1", userId: "user-1", role: "OWNER" as const };
const accessService = {
  resolver: async () => ({
    requireActive: async () => undefined,
  }),
} as never;

function makeSession(mode: "SINGLE" | "MULTIPART", size: number): UploadSession {
  const now = new Date();
  return new UploadSession(
    "upload-1",
    ctx.workspaceId,
    ctx.userId,
    null,
    null,
    "photo.jpg",
    "image/jpeg",
    size,
    "workspaces/ws-1/blobs/blob-1",
    "PENDING",
    now,
    new Date(now.getTime() + 60_000),
    null,
    mode,
    mode === "MULTIPART" ? "mp-1" : null,
    mode === "MULTIPART" ? 8 : null,
    mode === "MULTIPART" ? 2 : null,
  );
}

describe("UploadContentUseCase", () => {
  it("stores a single upload through the API with the session mime type", async () => {
    const session = makeSession("SINGLE", 4);
    const putObject = jest.fn(async () => undefined);
    const uploads = {
      findById: jest.fn(async () => session),
    } as unknown as IUploadSessionRepository;
    const storage = { putObject } as unknown as IStorageService;
    const useCase = new UploadContentUseCase(uploads, storage, accessService);

    await tenantStorage.run(ctx, async () => {
      await useCase.uploadSingle({
        uploadId: session.id,
        body: Buffer.from([1, 2, 3, 4]),
      });
    });

    expect(putObject).toHaveBeenCalledWith(
      session.storageKey,
      Buffer.from([1, 2, 3, 4]),
      "image/jpeg",
    );
  });

  it("stores the last multipart part and validates its exact size", async () => {
    const session = makeSession("MULTIPART", 11); // 2 parts: 8 + 3
    const uploadMultipartPart = jest.fn(async () => undefined);
    const uploads = {
      findById: jest.fn(async () => session),
    } as unknown as IUploadSessionRepository;
    const storage = { uploadMultipartPart } as unknown as IStorageService;
    const useCase = new UploadContentUseCase(uploads, storage, accessService);

    await tenantStorage.run(ctx, async () => {
      await useCase.uploadPart({
        uploadId: session.id,
        partNumber: 2,
        body: Buffer.alloc(3),
      });
    });
    expect(uploadMultipartPart).toHaveBeenCalledWith(
      session.storageKey,
      "mp-1",
      2,
      Buffer.alloc(3),
    );

    await expect(
      tenantStorage.run(ctx, () =>
        useCase.uploadPart({
          uploadId: session.id,
          partNumber: 2,
          body: Buffer.alloc(2),
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("hides sessions from other users", async () => {
    const uploads = {
      findById: jest.fn(async () => makeSession("SINGLE", 4)),
    } as unknown as IUploadSessionRepository;
    const useCase = new UploadContentUseCase(uploads, {} as IStorageService, accessService);
    await expect(
      tenantStorage.run({ ...ctx, userId: "other" }, () =>
        useCase.uploadSingle({ uploadId: "upload-1", body: Buffer.alloc(4) }),
      ),
    ).rejects.toMatchObject({ statusCode: 404, errorCode: "UPLOAD_NOT_FOUND" });
  });
});
