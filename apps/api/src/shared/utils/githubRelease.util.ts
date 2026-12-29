import type { MobileLatestReleaseDTO } from "@ulises/shared";

interface CacheEntry {
  data: MobileLatestReleaseDTO;
  expiresAt: number;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubRelease {
  assets?: GitHubReleaseAsset[];
  body?: string | null;
  published_at?: string | null;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
let cache: CacheEntry | null = null;

/**
 * Lê a release rolling `android-latest` do GitHub (asset `Ulises.apk` +
 * `latest.json` com version/build) e devolve os metadados para a app nativa
 * verificar atualizações sem depender do Play Store.
 */
export async function getLatestAndroidRelease(): Promise<MobileLatestReleaseDTO> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.data;

  try {
    return await fetchLatestAndroidRelease(now);
  } catch (error) {
    // Se o GitHub falhar (rate limit/indisponibilidade), devolve a última
    // resposta conhecida em vez de rebentar a verificação de updates.
    if (cache) return cache.data;
    throw error;
  }
}

async function fetchLatestAndroidRelease(now: number): Promise<MobileLatestReleaseDTO> {
  const repo = process.env.MOBILE_RELEASE_REPO || "cleivaj/ulises";
  const tag = process.env.MOBILE_RELEASE_TAG || "android-latest";
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "ulises-api",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const releaseRes = await fetch(
    `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
    { headers },
  );
  if (!releaseRes.ok) {
    throw new Error(`GitHub release lookup failed (${releaseRes.status})`);
  }
  const release = (await releaseRes.json()) as GitHubRelease;
  const assets = release.assets ?? [];
  const apk = assets.find((asset) => asset.name === "Ulises.apk");
  if (!apk) throw new Error("APK asset not found in the latest mobile release");

  let version = "0.0.0";
  let build = 0;
  let publishedAt = release.published_at ?? null;
  let notes = release.body ?? null;

  const metaAsset = assets.find((asset) => asset.name === "latest.json");
  if (metaAsset) {
    const metaRes = await fetch(metaAsset.browser_download_url, {
      headers: { "User-Agent": "ulises-api" },
    });
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        version?: string;
        build?: number;
        publishedAt?: string;
        notes?: string | null;
      };
      if (meta.version) version = String(meta.version);
      if (typeof meta.build === "number") build = meta.build;
      if (meta.publishedAt) publishedAt = meta.publishedAt;
      if (meta.notes) notes = String(meta.notes);
    }
  }

  const data: MobileLatestReleaseDTO = {
    version,
    build,
    apkUrl: apk.browser_download_url,
    notes,
    publishedAt,
  };
  cache = { data, expiresAt: now + CACHE_TTL_MS };
  return data;
}
