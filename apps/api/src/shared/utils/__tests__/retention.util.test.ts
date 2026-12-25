import { readDaysEnv, resolveRetentionCutoff } from "../retention.util";

describe("retention utils", () => {
  const now = new Date("2026-06-01T12:00:00.000Z");
  const day = 24 * 60 * 60 * 1000;

  it("resolveRetentionCutoff subtracts days from now", () => {
    expect(resolveRetentionCutoff(30, now)?.toISOString()).toBe(
      new Date(now.getTime() - 30 * day).toISOString(),
    );
    expect(resolveRetentionCutoff(0.5, now)?.toISOString()).toBe(
      new Date(now.getTime() - 0.5 * day).toISOString(),
    );
  });

  it.each([0, -1, NaN, Infinity, -Infinity])(
    "resolveRetentionCutoff disables with %p",
    (days) => {
      expect(resolveRetentionCutoff(days, now)).toBeNull();
    },
  );

  it("readDaysEnv reads valid numbers and falls back otherwise", () => {
    const key = "TEST_RETENTION_DAYS";
    const previous = process.env[key];
    try {
      delete process.env[key];
      expect(readDaysEnv(key, 90)).toBe(90);
      process.env[key] = "  15 ";
      expect(readDaysEnv(key, 90)).toBe(15);
      process.env[key] = "0";
      expect(readDaysEnv(key, 90)).toBe(0);
      process.env[key] = "not-a-number";
      expect(readDaysEnv(key, 90)).toBe(90);
      process.env[key] = "";
      expect(readDaysEnv(key, 90)).toBe(90);
    } finally {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  });
});
