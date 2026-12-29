import type { MobileLatestReleaseDTO } from "@ulises/shared";

interface CacheEntry {
  data: MobileLatestReleaseDTO;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
let cache: CacheEntry | null = null;

/**
 * Lê os metadados da release rolling `android-latest` diretamente dos assets
 * públicos do GitHub (`latest.json` + `Ulises.apk`), sem usar a REST API do
 * GitHub — evita o limite de 60 pedidos/hora por IP (partilhado com o PC).
 */
export async function getLatestAndroidRelease(): Promise<MobileLatestReleaseDTO> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.data;

  try {
    return await fetchLatestAndroidRelease(now);
  } catch (error) {
    // Se o GitHub falhar, devolve a última resposta conhecida em vez de
    // rebentar a verificação de updates.
    if (cache) return cache.data;
    throw error;
  }
}

async function fetchLatestAndroidRelease(now: number): Promise<MobileLatestReleaseDTO> {
  const repo = process.env.MOBILE_RELEASE_REPO || "cleivaj/ulises";
  const tag = process.env.MOBILE_RELEASE_TAG || "android-latest";
  const base = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}`;

  const metaRes = await fetch(`${base}/latest.json`, {
    headers: { Accept: "application/json", "User-Agent": "ulises-api" },
    redirect: "follow",
  });
  if (!metaRes.ok) {
    throw new Error(`Latest release metadata lookup failed (${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    version?: string;
    build?: number;
    publishedAt?: string | null;
    notes?: string | null;
  };
  if (!meta.version || typeof meta.build !== "number") {
    throw new Error("Invalid latest.json in the latest mobile release");
  }

  const data: MobileLatestReleaseDTO = {
    version: String(meta.version),
    build: meta.build,
    apkUrl: `${base}/Ulises.apk`,
    notes: meta.notes ? String(meta.notes) : `APK Android v${meta.version} (build ${meta.build})`,
    publishedAt: meta.publishedAt ?? null,
  };
  cache = { data, expiresAt: now + CACHE_TTL_MS };
  return data;
}
