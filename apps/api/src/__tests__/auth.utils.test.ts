import { splitRefreshToken } from "../modules/Auth/application/refreshToken.util";
import { hashToken, isTokenHashMatch } from "../modules/Auth/domain/utils/tokenHash.util";
import { slugify } from "../modules/Workspace/domain/utils/slugify";

describe("refresh token utils", () => {
  it("splits sessionId.secret", () => {
    expect(splitRefreshToken("sess-1.abc.def")).toEqual({ sessionId: "sess-1", secret: "abc.def" });
  });

  it.each([null, undefined, "", "nodot", ".secret", "session."])(
    "rejects malformed token %p",
    (raw) => {
      expect(splitRefreshToken(raw)).toBeNull();
    },
  );

  it("hashes and compares secrets in constant time", () => {
    const hash = hashToken("super-secret");
    expect(hash).toHaveLength(64);
    expect(isTokenHashMatch("super-secret", hash)).toBe(true);
    expect(isTokenHashMatch("other-secret", hash)).toBe(false);
  });
});

describe("slugify", () => {
  it("strips accents and spaces", () => {
    expect(slugify("  Meu Espaço Pessoal  ")).toBe("meu-espaco-pessoal");
  });

  it("falls back to workspace", () => {
    expect(slugify("!!!")).toBe("workspace");
  });
});
