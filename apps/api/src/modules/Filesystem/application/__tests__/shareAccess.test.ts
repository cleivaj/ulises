import { ShareLink } from "../../domain/entities/ShareLink.entity";
import { issueShareAccessToken, verifyShareAccessToken } from "../shareAccessToken.util";
import { getFrontUrl } from "../../../../shared/utils/frontUrl.util";

function makeShare(overrides: Partial<{ expiresAt: Date | null; revokedAt: Date | null }> = {}) {
  const now = new Date("2026-01-01T00:00:00Z");
  return new ShareLink(
    "share-1",
    "ws-1",
    "entry-1",
    "hash",
    null,
    "user-1",
    "expiresAt" in overrides ? overrides.expiresAt ?? null : new Date("2026-01-08T00:00:00Z"),
    overrides.revokedAt ?? null,
    0,
    null,
    now,
  );
}

describe("ShareLink entity", () => {
  const beforeExpiry = new Date("2026-01-02T00:00:00Z");
  const afterExpiry = new Date("2026-01-09T00:00:00Z");

  it("is active until expiry and never expires when expiresAt is null", () => {
    const share = makeShare();
    expect(share.isActive(beforeExpiry)).toBe(true);
    expect(share.isExpired(afterExpiry)).toBe(true);
    expect(share.isActive(afterExpiry)).toBe(false);

    const forever = makeShare({ expiresAt: null });
    expect(forever.isActive(afterExpiry)).toBe(true);
  });

  it("revoking is permanent even before expiry, and idempotent", () => {
    const share = makeShare();
    share.revoke(beforeExpiry);
    share.revoke(afterExpiry);
    expect(share.isRevoked()).toBe(true);
    expect(share.revokedAt).toEqual(beforeExpiry);
    expect(share.isActive(beforeExpiry)).toBe(false);
  });

  it("records accesses without mutating createdAt/expiresAt", () => {
    const share = makeShare();
    share.recordAccess(beforeExpiry);
    share.recordAccess(afterExpiry);
    expect(share.accessCount).toBe(2);
    expect(share.lastAccessedAt).toEqual(afterExpiry);
  });

  it("downloads are unlimited by default and can be disabled or capped", () => {
    const make = (allowDownload: boolean, maxDownloads: number | null) =>
      new ShareLink(
        "share-1",
        "ws-1",
        "entry-1",
        "hash",
        null,
        "user-1",
        null,
        null,
        0,
        null,
        new Date("2026-01-01T00:00:00Z"),
        allowDownload,
        maxDownloads,
        0,
      );

    const unlimited = make(true, null);
    expect(unlimited.allowDownload).toBe(true);
    expect(unlimited.downloadsRemaining).toBeNull();
    expect(unlimited.canDownload()).toBe(true);

    const viewOnly = make(false, null);
    expect(viewOnly.canDownload()).toBe(false);
    expect(viewOnly.downloadsRemaining).toBeNull();

    const capped = make(true, 2);
    expect(capped.downloadsRemaining).toBe(2);
    expect(capped.canDownload()).toBe(true);
    capped.recordDownload();
    expect(capped.downloadCount).toBe(1);
    expect(capped.downloadsRemaining).toBe(1);
    expect(capped.canDownload()).toBe(true);
    capped.recordDownload();
    expect(capped.downloadsRemaining).toBe(0);
    expect(capped.canDownload()).toBe(false);
    capped.recordDownload();
    expect(capped.downloadsRemaining).toBe(0);
    expect(capped.canDownload()).toBe(false);
  });
});

describe("share access tokens", () => {
  it("issues and verifies a token bound to the share id", () => {
    const { token, expiresIn } = issueShareAccessToken("share-42");
    expect(expiresIn).toBeGreaterThan(0);
    expect(verifyShareAccessToken(token)).toBe("share-42");
  });

  it("rejects garbage, tampered tokens and user access tokens", () => {
    expect(verifyShareAccessToken("not-a-token")).toBeNull();

    const { token } = issueShareAccessToken("share-42");
    expect(verifyShareAccessToken(`${token}x`)).toBeNull();

    // Um JWT de utilizador (sem audiência de share) não serve para desbloquear shares.
    const jwt = require("jsonwebtoken") as typeof import("jsonwebtoken");
    const userToken = jwt.sign(
      { id: "u1", email: "a@b.c" },
      process.env.JWT_SECRET as string,
      { expiresIn: 60 },
    );
    expect(verifyShareAccessToken(userToken)).toBeNull();
  });

  it("builds the front URL without trailing slashes", () => {
    const previous = process.env.FRONT_URL;
    process.env.FRONT_URL = "https://app.example.com/";
    expect(getFrontUrl()).toBe("https://app.example.com");
    if (previous === undefined) delete process.env.FRONT_URL;
    else process.env.FRONT_URL = previous;
  });
});
