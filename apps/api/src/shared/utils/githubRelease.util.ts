import type { DesktopLatestReleaseDTO, MobileLatestReleaseDTO } from "@ulises/shared";
import { Readable } from "node:stream";
import { getFrontUrl } from "./frontUrl.util";

interface CacheEntry {
  data: MobileLatestReleaseDTO;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
let cache: CacheEntry | null = null;
let releaseAsset: { build: number; version: string; url: string } | null = null;

export interface AndroidApkFile {
  version: string;
  build: number;
  fileName: string;
  contentType: string;
  data: Buffer;
}

let apkCache: AndroidApkFile | null = null;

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

  const version = String(meta.version);
  releaseAsset = { build: meta.build, version, url: `${base}/Ulises.apk` };
  const data: MobileLatestReleaseDTO = {
    version,
    build: meta.build,
    // A app descarrega sempre do nosso próprio domínio (Express), nunca do
    // GitHub — evita pedir login/redirect do GitHub no browser do telemóvel.
    apkUrl: `${getFrontUrl()}/api/v1/mobile/apk`,
    notes: meta.notes ? String(meta.notes) : `APK Android v${version} (build ${meta.build})`,
    publishedAt: meta.publishedAt ?? null,
  };
  cache = { data, expiresAt: now + CACHE_TTL_MS };
  return data;
}

/**
 * Obtém os bytes da APK Android mais recente (com cache em memória por build)
 * para o Express servir diretamente em `/api/v1/mobile/apk`.
 */
export async function getLatestAndroidApk(): Promise<AndroidApkFile> {
  let release: MobileLatestReleaseDTO;
  try {
    release = await getLatestAndroidRelease();
  } catch (error) {
    if (apkCache) return apkCache;
    throw error;
  }

  if (
    apkCache &&
    apkCache.build === release.build &&
    apkCache.version === release.version
  ) {
    return apkCache;
  }

  const repo = process.env.MOBILE_RELEASE_REPO || "cleivaj/ulises";
  const tag = process.env.MOBILE_RELEASE_TAG || "android-latest";
  const sourceUrl =
    releaseAsset && releaseAsset.build === release.build
      ? releaseAsset.url
      : `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/Ulises.apk`;

  const upstream = await fetch(sourceUrl, {
    redirect: "follow",
    headers: {
      Accept: "application/vnd.android.package-archive",
      "User-Agent": "ulises-api",
    },
  });
  if (!upstream.ok) {
    throw new Error(`APK download failed (${upstream.status})`);
  }
  const data = Buffer.from(await upstream.arrayBuffer());
  if (data.length === 0) {
    throw new Error("APK download returned an empty file");
  }

  apkCache = {
    version: release.version,
    build: release.build,
    fileName: `Ulises-${release.version}.apk`,
    contentType: "application/vnd.android.package-archive",
    data,
  };
  return apkCache;
}

// ---------- Desktop (Tauri AppImage) ----------

interface DesktopCacheEntry {
  data: DesktopLatestReleaseDTO;
  assetUrl: string;
  expiresAt: number;
}

let desktopCache: DesktopCacheEntry | null = null;

export async function getLatestDesktopRelease(): Promise<DesktopLatestReleaseDTO> {
  const now = Date.now();
  if (desktopCache && desktopCache.expiresAt > now) return desktopCache.data;
  try {
    return await fetchLatestDesktopRelease(now);
  } catch (error) {
    if (desktopCache) return desktopCache.data;
    throw error;
  }
}

async function fetchLatestDesktopRelease(now: number): Promise<DesktopLatestReleaseDTO> {
  const repo = process.env.MOBILE_RELEASE_REPO || "cleivaj/ulises";
  const tag = process.env.DESKTOP_RELEASE_TAG || "desktop-latest";
  const base = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}`;
  const metaRes = await fetch(`${base}/latest.json`, {
    headers: { Accept: "application/json", "User-Agent": "ulises-api" },
    redirect: "follow",
  });
  if (!metaRes.ok) {
    throw new Error(`Desktop release metadata lookup failed (${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    version?: string;
    publishedAt?: string | null;
    assets?: { appimage?: string };
  };
  if (!meta.version) throw new Error("Invalid desktop latest.json");
  const assetName = meta.assets?.appimage || "Ulises-Linux.AppImage";
  const data: DesktopLatestReleaseDTO = {
    version: String(meta.version),
    downloadUrl: `${getFrontUrl()}/api/v1/desktop/appimage`,
    notes: `Ulises Desktop AppImage v${meta.version}`,
    publishedAt: meta.publishedAt ?? null,
  };
  desktopCache = { data, assetUrl: `${base}/${assetName}`, expiresAt: now + CACHE_TTL_MS };
  return data;
}

export interface DesktopAppImageStream {
  stream: Readable;
  fileName: string;
  contentLength: string | null;
}

export async function getLatestDesktopAppImageStream(): Promise<DesktopAppImageStream> {
  let release: DesktopLatestReleaseDTO;
  try {
    release = await getLatestDesktopRelease();
  } catch (error) {
    if (!desktopCache) throw error;
    release = desktopCache.data;
  }
  const assetUrl = desktopCache?.assetUrl;
  if (!assetUrl) throw new Error("Desktop release asset not available");
  const upstream = await fetch(assetUrl, {
    redirect: "follow",
    headers: {
      Accept: "application/octet-stream",
      "User-Agent": "ulises-api",
    },
  });
  if (!upstream.ok || !upstream.body) {
    throw new Error(`Desktop AppImage download failed (${upstream.status})`);
  }
  return {
    stream: Readable.fromWeb(upstream.body as never),
    fileName: `Ulises-${release.version}-x86_64.AppImage`,
    contentLength: upstream.headers.get("content-length"),
  };
}
