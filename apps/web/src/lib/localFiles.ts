import { registerPlugin } from "@capacitor/core";
import { nativePlatform } from "./platform";

export interface LocalRoot {
  uri: string;
  name: string;
}

export interface LocalEntry {
  uri: string;
  name: string;
  isDirectory: boolean;
  size: number;
  lastModified: number;
  mimeType: string | null;
}

export interface ResolvedExternalPath {
  path: string | null;
  exists: boolean;
  isDirectory: boolean;
}

interface NativeLocalFilesPlugin {
  getAllFilesAccess(): Promise<{ granted: boolean }>;
  requestAllFilesAccess(): Promise<{ granted: boolean }>;
  listRoots(): Promise<{ roots: LocalRoot[] }>;
  list(options: { uri: string }): Promise<{ entries: LocalEntry[] }>;
  createFolder(options: { parentUri: string; name: string }): Promise<LocalEntry>;
  rename(options: { uri: string; newName: string }): Promise<LocalEntry>;
  delete(options: { uri: string }): Promise<void>;
  uploadToUrl(options: {
    uri: string;
    url: string;
    headers?: Record<string, string>;
    offset?: number;
    length?: number;
  }): Promise<void>;
  downloadToFolder(options: {
    url: string;
    headers?: Record<string, string>;
    parentUri: string;
    name: string;
    mimeType?: string | null;
  }): Promise<LocalEntry>;
  resolveExternalPath(options: {
    uri: string;
  }): Promise<Partial<ResolvedExternalPath>>;
  openFile(options: { uri: string; mimeType?: string | null }): Promise<void>;
  copyEntry(options: { uri: string; destParentUri: string }): Promise<LocalEntry>;
  moveEntry(options: { uri: string; destParentUri: string }): Promise<LocalEntry>;
  shareFiles(options: { uris: string[] }): Promise<void>;
  createZip(options: {
    uris: string[];
    parentUri: string;
    name?: string;
  }): Promise<LocalEntry>;
  extractZip(options: { uri: string; parentUri: string }): Promise<LocalEntry>;
  search(options: { rootUri: string; query: string }): Promise<{ entries: LocalEntry[] }>;
  saveDownloadToOffline(options: {
    url: string;
    fileId: string;
    name: string;
    headers?: Record<string, string>;
  }): Promise<{ localUri: string; size: number }>;
  deleteOfflineFile(options: { uri: string }): Promise<void>;
  saveDownloadToCache(options: {
    url: string;
    cacheKey: string;
    name: string;
    headers?: Record<string, string>;
  }): Promise<{ localUri: string; size: number }>;
  openPdfPreview(options: {
    url?: string;
    uri?: string;
    cacheKey: string;
    headers?: Record<string, string>;
  }): Promise<{ pageCount: number }>;
  renderPdfPage(options: {
    cacheKey: string;
    page: number;
    width: number;
  }): Promise<{
    imageBase64: string;
    width: number;
    height: number;
    pageCount: number;
  }>;
}

const NativeLocalFiles = registerPlugin<NativeLocalFilesPlugin>("LocalFiles");

/** O plugin LocalFiles só existe no Android (gestor de ficheiros com All files access). */
export function isLocalFilesAvailable(): boolean {
  return nativePlatform() === "android";
}

function requireAvailable(): void {
  if (!isLocalFilesAvailable()) {
    throw new Error("Local files are only available in the Android app");
  }
}

function normalizeEntry(entry: Partial<LocalEntry>): LocalEntry {
  return {
    uri: String(entry.uri ?? ""),
    name: String(entry.name ?? "Unnamed"),
    isDirectory: Boolean(entry.isDirectory),
    size: Number(entry.size ?? 0),
    lastModified: Number(entry.lastModified ?? 0),
    mimeType: entry.mimeType ? String(entry.mimeType) : null,
  };
}

/** Converte `file:///storage/...` (percent-encoded) num caminho absoluto. */
export function pathFromFileUri(uri: string): string | null {
  if (!uri.startsWith("file://")) return null;
  try {
    const path = decodeURIComponent(uri.slice("file://".length));
    return path.startsWith("/") ? path : `/${path}`;
  } catch {
    return null;
  }
}

/** Converte um caminho absoluto num `file://` compatível com Uri.fromFile. */
export function fileUriFromPath(path: string): string {
  const encoded = path
    .split("/")
    .map((part, index) => (index === 0 ? "" : encodeURIComponent(part)))
    .join("/");
  return `file://${encoded}`;
}

export const localFiles = {
  available: isLocalFilesAvailable,

  async getAllFilesAccess(): Promise<boolean> {
    requireAvailable();
    const result = await NativeLocalFiles.getAllFilesAccess();
    return Boolean(result.granted);
  },

  async requestAllFilesAccess(): Promise<boolean> {
    requireAvailable();
    const result = await NativeLocalFiles.requestAllFilesAccess();
    return Boolean(result.granted);
  },

  async resolveExternalPath(uri: string): Promise<ResolvedExternalPath> {
    requireAvailable();
    const result = await NativeLocalFiles.resolveExternalPath({ uri });
    return {
      path: result.path ? String(result.path) : null,
      exists: Boolean(result.exists),
      isDirectory: Boolean(result.isDirectory),
    };
  },

  async openFile(uri: string, mimeType?: string | null): Promise<void> {
    requireAvailable();
    await NativeLocalFiles.openFile({ uri, mimeType: mimeType ?? undefined });
  },

  async copyEntry(uri: string, destParentUri: string): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.copyEntry({ uri, destParentUri }));
  },

  async moveEntry(uri: string, destParentUri: string): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.moveEntry({ uri, destParentUri }));
  },

  async shareFiles(uris: string[]): Promise<void> {
    requireAvailable();
    await NativeLocalFiles.shareFiles({ uris });
  },

  async createZip(uris: string[], parentUri: string, name?: string): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.createZip({ uris, parentUri, name }));
  },

  async extractZip(uri: string, parentUri: string): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.extractZip({ uri, parentUri }));
  },

  async search(rootUri: string, query: string): Promise<LocalEntry[]> {
    requireAvailable();
    const result = await NativeLocalFiles.search({ rootUri, query });
    return (result.entries ?? []).map(normalizeEntry);
  },

  async saveDownloadToOffline(options: {
    url: string;
    fileId: string;
    name: string;
    headers?: Record<string, string>;
  }): Promise<{ localUri: string; size: number }> {
    requireAvailable();
    const result = await NativeLocalFiles.saveDownloadToOffline(options);
    return {
      localUri: String(result.localUri ?? ""),
      size: Number(result.size ?? 0),
    };
  },

  async deleteOfflineFile(uri: string): Promise<void> {
    requireAvailable();
    await NativeLocalFiles.deleteOfflineFile({ uri });
  },

  async saveDownloadToCache(options: {
    url: string;
    cacheKey: string;
    name: string;
    headers?: Record<string, string>;
  }): Promise<{ localUri: string; size: number }> {
    requireAvailable();
    const result = await NativeLocalFiles.saveDownloadToCache(options);
    return {
      localUri: String(result.localUri ?? ""),
      size: Number(result.size ?? 0),
    };
  },

  async openPdfPreview(url: string, cacheKey: string): Promise<number> {
    requireAvailable();
    const result = await NativeLocalFiles.openPdfPreview({ url, cacheKey });
    return Number(result.pageCount ?? 0);
  },

  async openLocalPdfPreview(uri: string, cacheKey: string): Promise<number> {
    requireAvailable();
    const result = await NativeLocalFiles.openPdfPreview({ uri, cacheKey });
    return Number(result.pageCount ?? 0);
  },

  async renderPdfPage(
    cacheKey: string,
    page: number,
    width = 1400,
  ): Promise<{ imageBase64: string; width: number; height: number; pageCount: number }> {
    requireAvailable();
    const result = await NativeLocalFiles.renderPdfPage({ cacheKey, page, width });
    return {
      imageBase64: String(result.imageBase64 ?? ""),
      width: Number(result.width ?? 0),
      height: Number(result.height ?? 0),
      pageCount: Number(result.pageCount ?? 0),
    };
  },

  async listRoots(): Promise<LocalRoot[]> {
    requireAvailable();
    const result = await NativeLocalFiles.listRoots();
    return (result.roots ?? []).map((root) => ({
      uri: String(root.uri),
      name: String(root.name || "Storage"),
    }));
  },

  async list(uri: string): Promise<LocalEntry[]> {
    requireAvailable();
    const result = await NativeLocalFiles.list({ uri });
    return (result.entries ?? []).map(normalizeEntry);
  },

  async createFolder(parentUri: string, name: string): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.createFolder({ parentUri, name }));
  },

  async rename(uri: string, newName: string): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.rename({ uri, newName }));
  },

  async delete(uri: string): Promise<void> {
    requireAvailable();
    await NativeLocalFiles.delete({ uri });
  },

  async uploadToUrl(options: {
    uri: string;
    url: string;
    headers?: Record<string, string>;
    offset?: number;
    length?: number;
  }): Promise<void> {
    requireAvailable();
    await NativeLocalFiles.uploadToUrl(options);
  },

  async downloadToFolder(options: {
    url: string;
    headers?: Record<string, string>;
    parentUri: string;
    name: string;
    mimeType?: string | null;
  }): Promise<LocalEntry> {
    requireAvailable();
    return normalizeEntry(await NativeLocalFiles.downloadToFolder(options));
  },
};

/** Cache key determinística para PDFs locais/offline (FNV-1a). */
export function localPdfCacheKey(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `local-${(hash >>> 0).toString(16)}`;
}
