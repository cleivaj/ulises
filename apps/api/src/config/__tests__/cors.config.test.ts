import { parseCorsOrigins } from "../cors.config";

describe("parseCorsOrigins", () => {
  it("returns null when unset/empty so CORS reflects the request origin (dev default)", () => {
    expect(parseCorsOrigins(undefined)).toBeNull();
    expect(parseCorsOrigins("")).toBeNull();
    expect(parseCorsOrigins("  ,  ")).toBeNull();
  });

  it("parses a comma-separated allowlist, trimming and dropping empties", () => {
    expect(
      parseCorsOrigins(" https://app.example.com , capacitor://localhost ,, https://localhost "),
    ).toEqual(["https://app.example.com", "capacitor://localhost", "https://localhost"]);
  });
});
