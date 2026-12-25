import { validateEntryName, isSha256Hex } from "../fileName.util";
import { InvalidNameError } from "../../errors/Filesystem.errors";

describe("validateEntryName", () => {
  it("trims and accepts a regular name", () => {
    expect(validateEntryName("  report.pdf  ")).toBe("report.pdf");
  });

  it("accepts unicode names", () => {
    expect(validateEntryName("Relatório final — cópia.txt")).toBe("Relatório final — cópia.txt");
  });

  it.each(["", "   ", ".", "..", "a/b", "a\\b", "bad\u0000name", "line\nbreak"])(
    "rejects invalid name %p",
    (name) => {
      expect(() => validateEntryName(name)).toThrow(InvalidNameError);
    },
  );

  it("rejects names longer than 255 chars", () => {
    expect(() => validateEntryName("a".repeat(256))).toThrow(InvalidNameError);
  });
});

describe("isSha256Hex", () => {
  it("accepts 64 hex chars (any case)", () => {
    expect(isSha256Hex("a".repeat(64))).toBe(true);
    expect(isSha256Hex("A1".repeat(32))).toBe(true);
  });

  it("rejects wrong lengths / non-hex", () => {
    expect(isSha256Hex("a".repeat(63))).toBe(false);
    expect(isSha256Hex("g".repeat(64))).toBe(false);
  });
});
