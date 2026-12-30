import { injectable } from "tsyringe";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";
import { DOWNLOAD_URL_TTL_SECONDS, UPLOAD_URL_TTL_SECONDS } from "@ulises/shared";
import {
  CompletedMultipartPart,
  IStorageService,
  MultipartUploadInfo,
  PresignedDownloadUrl,
  PresignedUploadUrl,
  StoredMultipartPart,
  StoredObjectInfo,
} from "../../domain/services/IStorage.service";
import { UploadIncompleteError } from "../../domain/errors/Filesystem.errors";

/**
 * Driver S3-compatible (Cloudflare R2 em produção, MinIO em desenvolvimento).
 * A configuração vem toda de variáveis de ambiente (ver config/env.config.ts).
 */
@injectable()
export class S3StorageService implements IStorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.bucket = process.env.STORAGE_BUCKET as string;
    this.client = new S3Client({
      region: process.env.STORAGE_REGION ?? "auto",
      endpoint: process.env.STORAGE_ENDPOINT,
      forcePathStyle: process.env.STORAGE_FORCE_PATH_STYLE === "true",
      credentials: {
        accessKeyId: process.env.STORAGE_ACCESS_KEY_ID as string,
        secretAccessKey: process.env.STORAGE_SECRET_ACCESS_KEY as string,
      },
    });
  }

  async createUploadUrl(key: string, mimeType: string): Promise<PresignedUploadUrl> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: mimeType,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    });
    return {
      url,
      method: "PUT",
      headers: { "Content-Type": mimeType },
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    };
  }

  async createDownloadUrl(key: string, fileName: string): Promise<PresignedDownloadUrl> {
    const safeName = fileName.replace(/["\\\r\n]/g, "_");
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: DOWNLOAD_URL_TTL_SECONDS,
    });
    return { url, expiresIn: DOWNLOAD_URL_TTL_SECONDS };
  }

  async createPreviewUrl(key: string, fileName: string): Promise<PresignedDownloadUrl> {
    const safeName = fileName.replace(/["\\\r\n]/g, "_");
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: DOWNLOAD_URL_TTL_SECONDS,
    });
    return { url, expiresIn: DOWNLOAD_URL_TTL_SECONDS };
  }

  async getObjectStream(key: string): Promise<Readable> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!result.Body) {
      throw new Error(`Storage object has no body: ${key}`);
    }
    return result.Body as Readable;
  }

  async getObjectBytes(key: string, maxBytes = 64 * 1024 * 1024): Promise<Buffer> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (result.ContentLength !== undefined && Number(result.ContentLength) > maxBytes) {
      throw new Error(`Storage object exceeds ${maxBytes} bytes: ${key}`);
    }
    if (!result.Body) {
      throw new Error(`Storage object has no body: ${key}`);
    }
    const body = result.Body as unknown as { transformToByteArray(): Promise<Uint8Array> };
    const bytes = await body.transformToByteArray();
    if (bytes.byteLength > maxBytes) {
      throw new Error(`Storage object exceeds ${maxBytes} bytes: ${key}`);
    }
    return Buffer.from(bytes);
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async head(key: string): Promise<StoredObjectInfo | null> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return {
        size: Number(result.ContentLength ?? 0),
        mimeType: result.ContentType ?? null,
      };
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }
  }

  // ---------- Multipart upload ----------

  async createMultipartUpload(key: string, mimeType: string): Promise<MultipartUploadInfo> {
    const result = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: mimeType,
      }),
    );
    if (!result.UploadId) {
      throw new Error("Storage did not return a multipart upload id");
    }
    return { uploadId: result.UploadId };
  }

  async createMultipartPartUrl(
    key: string,
    uploadId: string,
    partNumber: number,
  ): Promise<PresignedUploadUrl> {
    const command = new UploadPartCommand({
      Bucket: this.bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    });
    return { url, method: "PUT", headers: {}, expiresIn: UPLOAD_URL_TTL_SECONDS };
  }

  async uploadMultipartPart(
    key: string,
    uploadId: string,
    partNumber: number,
    body: Buffer,
  ): Promise<void> {
    await this.client.send(
      new UploadPartCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
        Body: body,
      }),
    );
  }

  async listMultipartParts(key: string, uploadId: string): Promise<StoredMultipartPart[]> {
    const parts: StoredMultipartPart[] = [];
    let marker: string | undefined;
    try {
      // Paginação (S3 devolve no máximo 1000 partes por chamada).
      for (;;) {
        const result = await this.client.send(
          new ListPartsCommand({
            Bucket: this.bucket,
            Key: key,
            UploadId: uploadId,
            PartNumberMarker: marker,
          }),
        );
        for (const part of result.Parts ?? []) {
          if (part.PartNumber === undefined || part.Size === undefined) continue;
          parts.push({
            partNumber: part.PartNumber,
            etag: part.ETag ?? "",
            size: Number(part.Size),
          });
        }
        if (!result.IsTruncated || !result.NextPartNumberMarker) break;
        marker = result.NextPartNumberMarker;
      }
    } catch (error) {
      if (isNoSuchUpload(error)) {
        throw new UploadIncompleteError(
          "Multipart upload not found in storage. Start a new upload.",
        );
      }
      throw error;
    }
    return parts.sort((a, b) => a.partNumber - b.partNumber);
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: CompletedMultipartPart[],
  ): Promise<void> {
    try {
      await this.client.send(
        new CompleteMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          MultipartUpload: {
            Parts: parts
              .slice()
              .sort((a, b) => a.partNumber - b.partNumber)
              .map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
          },
        }),
      );
    } catch (error) {
      if (isNoSuchUpload(error)) {
        throw new UploadIncompleteError(
          "Multipart upload not found in storage. Start a new upload.",
        );
      }
      throw error;
    }
  }

  async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    try {
      await this.client.send(
        new AbortMultipartUploadCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
        }),
      );
    } catch (error) {
      if (isNoSuchUpload(error) || isNotFound(error)) return;
      throw error;
    }
  }
}

function isNoSuchUpload(error: unknown): boolean {
  const err = error as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err?.name === "NoSuchUpload" ||
    err?.Code === "NoSuchUpload" ||
    err?.$metadata?.httpStatusCode === 404
  );
}

function isNotFound(error: unknown): boolean {
  const err = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err?.name === "NotFound" ||
    err?.name === "NoSuchKey" ||
    err?.$metadata?.httpStatusCode === 404
  );
}
