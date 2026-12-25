import {
  MAX_FILE_SIZE_BYTES,
  MULTIPART_MAX_PARTS,
  MULTIPART_PART_SIZE_BYTES,
  MULTIPART_THRESHOLD_BYTES,
} from "@ulises/shared";
import {
  computeMultipartPartCount,
  expectedPartCountForSize,
  isMultipartPartCountSupported,
  resolveUploadMode,
  shouldUseMultipart,
  validateMultipartParts,
} from "../multipart.helper";

describe("multipart upload helpers", () => {
  it("switches to multipart only above the threshold", () => {
    expect(shouldUseMultipart(1)).toBe(false);
    expect(shouldUseMultipart(MULTIPART_THRESHOLD_BYTES)).toBe(false);
    expect(shouldUseMultipart(MULTIPART_THRESHOLD_BYTES + 1)).toBe(true);
    expect(resolveUploadMode(MULTIPART_THRESHOLD_BYTES)).toBe("SINGLE");
    expect(resolveUploadMode(MULTIPART_THRESHOLD_BYTES + 1)).toBe("MULTIPART");
  });

  it("computes part counts and supports the maximum file size", () => {
    expect(computeMultipartPartCount(20, 8)).toBe(3);
    expect(computeMultipartPartCount(16, 8)).toBe(2);
    expect(computeMultipartPartCount(0, 8)).toBe(0);
    expect(computeMultipartPartCount(20, 0)).toBe(0);

    const maxParts = expectedPartCountForSize(MAX_FILE_SIZE_BYTES);
    expect(maxParts).toBe(Math.ceil(MAX_FILE_SIZE_BYTES / MULTIPART_PART_SIZE_BYTES));
    expect(maxParts).toBeLessThanOrEqual(MULTIPART_MAX_PARTS);
    expect(isMultipartPartCountSupported(MAX_FILE_SIZE_BYTES)).toBe(true);
    expect(isMultipartPartCountSupported(MULTIPART_MAX_PARTS * MULTIPART_PART_SIZE_BYTES + 1)).toBe(
      false,
    );
  });

  describe("validateMultipartParts", () => {
    const meta = { totalParts: 3, partSize: 8, totalSize: 20 };
    const good = [
      { partNumber: 1, etag: '"e1"', size: 8 },
      { partNumber: 2, etag: '"e2"', size: 8 },
      { partNumber: 3, etag: '"e3"', size: 4 },
    ];

    it("accepts a complete upload and returns sorted etags", () => {
      const result = validateMultipartParts(
        [good[2], good[0], good[1]],
        meta,
      );
      expect(result).toEqual({
        ok: true,
        parts: [
          { partNumber: 1, etag: '"e1"' },
          { partNumber: 2, etag: '"e2"' },
          { partNumber: 3, etag: '"e3"' },
        ],
      });
    });

    it("reports missing parts", () => {
      const result = validateMultipartParts([good[0], good[2]], meta);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.missingParts).toEqual([2]);
        expect(result.message).toContain("missing part 2");
      }
    });

    it("rejects wrong part sizes (non-last parts must equal partSize)", () => {
      const shortMiddle = [
        good[0],
        { partNumber: 2, etag: '"e2"', size: 7 },
        { partNumber: 3, etag: '"e3"', size: 5 },
      ];
      const result = validateMultipartParts(shortMiddle, meta);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain("Part 2 has 7 bytes");
    });

    it("rejects the last part if it does not match the remaining bytes", () => {
      const wrongLast = [
        good[0],
        good[1],
        { partNumber: 3, etag: '"e3"', size: 3 },
      ];
      const result = validateMultipartParts(wrongLast, meta);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain("Part 3 has 3 bytes");
    });

    it("rejects duplicates, out-of-range parts, empty etags and bad metadata", () => {
      expect(validateMultipartParts([good[0], good[0], good[1]], meta).ok).toBe(false);
      expect(
        validateMultipartParts([...good, { partNumber: 4, etag: '"x"', size: 1 }], meta).ok,
      ).toBe(false);
      const emptyEtag = [{ ...good[0], etag: "" }, good[1], good[2]];
      expect(validateMultipartParts(emptyEtag, meta).ok).toBe(false);
      expect(validateMultipartParts(good, { ...meta, totalParts: 0 }).ok).toBe(false);
      expect(validateMultipartParts(good, { ...meta, totalSize: 16 }).ok).toBe(false);
    });
  });
});
