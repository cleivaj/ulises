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

interface NativeLocalFilesPlugin {
  listRoots(): Promise<{ roots: LocalRoot[] }>;
  addRoot(): Promise<LocalRoot>;
  removeRoot(options: { uri: string }): Promise<void>;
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
}

const NativeLocalFiles = registerPlugin<NativeLocalFilesPlugin>("LocalFiles");

/** O plugin LocalFiles só existe no Android (SAF). */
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

export const localFiles = {
  available: isLocalFilesAvailable,

  async listRoots(): Promise<LocalRoot[]> {
    requireAvailable();
    const result = await NativeLocalFiles.listRoots();
    return (result.roots ?? []).map((root) => ({
      uri: String(root.uri),
      name: String(root.name || "Local folder"),
    }));
  },

  async addRoot(): Promise<LocalRoot | null> {
    requireAvailable();
    const result = await NativeLocalFiles.addRoot();
    if (!result || !result.uri) return null;
    return { uri: String(result.uri), name: String(result.name || "Local folder") };
  },

  async removeRoot(uri: string): Promise<void> {
    requireAvailable();
    await NativeLocalFiles.removeRoot({ uri });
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
