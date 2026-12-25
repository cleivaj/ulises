import {
  MULTIPART_MAX_PARTS,
  MULTIPART_PART_SIZE_BYTES,
  MULTIPART_THRESHOLD_BYTES,
  type UploadMode,
} from "@ulises/shared";

/** Ficheiros acima do limiar seguem em partes (S3 multipart upload). */
export function shouldUseMultipart(size: number): boolean {
  return size > MULTIPART_THRESHOLD_BYTES;
}

export function resolveUploadMode(size: number): UploadMode {
  return shouldUseMultipart(size) ? "MULTIPART" : "SINGLE";
}

export function computeMultipartPartCount(totalSize: number, partSize: number): number {
  if (
    !Number.isInteger(totalSize) ||
    totalSize <= 0 ||
    !Number.isInteger(partSize) ||
    partSize <= 0
  ) {
    return 0;
  }
  return Math.ceil(totalSize / partSize);
}

/** Número de partes esperado para um ficheiro com o tamanho dado (partes de 8 MiB). */
export function expectedPartCountForSize(size: number): number {
  return computeMultipartPartCount(size, MULTIPART_PART_SIZE_BYTES);
}

export function isMultipartPartCountSupported(size: number): boolean {
  const parts = expectedPartCountForSize(size);
  return parts > 0 && parts <= MULTIPART_MAX_PARTS;
}

export interface MultipartPartInput {
  partNumber: number;
  etag: string;
  size: number;
}

export interface ValidatedMultipartPart {
  partNumber: number;
  etag: string;
}

export type MultipartValidationResult =
  | { ok: true; parts: ValidatedMultipartPart[] }
  | { ok: false; message: string; missingParts?: number[] };

/**
 * Valida as partes presentes no storage contra o tamanho declarado:
 * todas as partes exceto a última têm exatamente `partSize`; a última tem
 * o resto; não podem faltar partes nem existir números fora do intervalo.
 */
export function validateMultipartParts(
  parts: MultipartPartInput[],
  options: { totalParts: number; partSize: number; totalSize: number },
): MultipartValidationResult {
  const { totalParts, partSize, totalSize } = options;

  if (
    !Number.isInteger(totalParts) ||
    totalParts < 1 ||
    !Number.isInteger(partSize) ||
    partSize < 1 ||
    !Number.isInteger(totalSize) ||
    totalSize < 1
  ) {
    return { ok: false, message: "Invalid multipart upload metadata" };
  }

  const lastPartSize = totalSize - (totalParts - 1) * partSize;
  if (lastPartSize <= 0 || lastPartSize > partSize) {
    return { ok: false, message: "Invalid multipart upload metadata" };
  }

  const byNumber = new Map<number, MultipartPartInput>();
  for (const part of parts) {
    if (
      !Number.isInteger(part.partNumber) ||
      part.partNumber < 1 ||
      part.partNumber > totalParts
    ) {
      return { ok: false, message: `Unexpected part number ${part.partNumber}` };
    }
    if (byNumber.has(part.partNumber)) {
      return { ok: false, message: `Duplicate part number ${part.partNumber}` };
    }
    if (!part.etag || !part.etag.trim()) {
      return { ok: false, message: `Part ${part.partNumber} has no ETag` };
    }
    byNumber.set(part.partNumber, part);
  }

  const missingParts: number[] = [];
  for (let n = 1; n <= totalParts; n++) {
    if (!byNumber.has(n)) missingParts.push(n);
  }
  if (missingParts.length > 0) {
    return {
      ok: false,
      message: `Upload incomplete: missing part${missingParts.length === 1 ? "" : "s"} ${missingParts.join(", ")}`,
      missingParts,
    };
  }

  const validated: ValidatedMultipartPart[] = [];
  for (let n = 1; n <= totalParts; n++) {
    const part = byNumber.get(n) as MultipartPartInput;
    const expectedSize = n === totalParts ? lastPartSize : partSize;
    if (part.size !== expectedSize) {
      return {
        ok: false,
        message: `Part ${n} has ${part.size} bytes but ${expectedSize} were expected`,
      };
    }
    validated.push({ partNumber: n, etag: part.etag });
  }

  return { ok: true, parts: validated };
}
