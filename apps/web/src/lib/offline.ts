import type {
  DownloadUrlDTO,
  FileEntryDTO,
  FolderListingDTO,
} from "@ulises/shared";
import { apiFetch } from "./api";
import { localId } from "./format";
import { localFiles, type LocalEntry } from "./localFiles";

export interface OfflineEntry {
  id: string;
  parentId: string | null;
  rootId: string;
  name: string;
  kind: "FILE" | "FOLDER";
  mimeType: string | null;
  size: number;
  pinnedAt: string;
  /** Só em ficheiros: file:// no armazenamento privado da app. */
  localUri?: string;
}

export interface QueuedUploadJob {
  id: string;
  entries: LocalEntry[];
  parentId: string | null;
  createdAt: string;
}

export interface QueuedDownloadJob {
  id: string;
  kind: "FILE" | "FOLDER";
  entry: FileEntryDTO;
  parentUri: string;
  label: string;
  createdAt: string;
}

const PINS_KEY = "ulises.offline.pins.v1";
const UPLOAD_QUEUE_KEY = "ulises.offline.uploadQueue.v1";
const DOWNLOAD_QUEUE_KEY = "ulises.offline.downloadQueue.v1";
const CHANGE_EVENT = "ulises-offline-changed";

function notify(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeOfflineChanges(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === PINS_KEY ||
      event.key === UPLOAD_QUEUE_KEY ||
      event.key === DOWNLOAD_QUEUE_KEY
    ) {
      listener();
    }
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota/privacidade: mantém só em memória
  }
  notify();
}

export function isOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

export function isNetworkError(error: unknown): boolean {
  if (!isOnline()) return true;
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /failed to fetch|load failed|network|timeout|timed out|unable to resolve host|failed to connect|connection|offline|econn|enotfound|networkerror/i.test(
    message,
  );
}

// ---------- Offline pins ----------

export function getOfflineEntries(): OfflineEntry[] {
  const entries = readJson<OfflineEntry[]>(PINS_KEY, []);
  if (!Array.isArray(entries)) return [];
  return entries.filter(
    (entry) =>
      entry &&
      typeof entry.id === "string" &&
      typeof entry.rootId === "string" &&
      typeof entry.name === "string" &&
      (entry.kind === "FILE" || entry.kind === "FOLDER"),
  );
}

export function getOfflineRoots(entries = getOfflineEntries()): OfflineEntry[] {
  return entries
    .filter((entry) => entry.rootId === entry.id)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getOfflineChildren(
  entries: OfflineEntry[],
  rootId: string,
  parentId: string,
): OfflineEntry[] {
  return entries
    .filter((entry) => entry.rootId === rootId && entry.parentId === parentId)
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "FOLDER" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function getOfflineEntry(id: string): OfflineEntry | null {
  return getOfflineEntries().find((entry) => entry.id === id) ?? null;
}

export function getOfflineUsageBytes(entries = getOfflineEntries()): number {
  return entries
    .filter((entry) => entry.kind === "FILE")
    .reduce((total, entry) => total + (Number(entry.size) || 0), 0);
}

export async function pinCloudFile(entry: FileEntryDTO): Promise<void> {
  const existing = getOfflineEntries();
  if (existing.some((item) => item.id === entry.id)) return;
  const data = await apiFetch<DownloadUrlDTO>(`/files/${entry.id}/download`);
  const saved = await localFiles.saveDownloadToOffline({
    url: data.url,
    fileId: entry.id,
    name: entry.name,
    headers: {},
  });
  const record: OfflineEntry = {
    id: entry.id,
    parentId: entry.parentId,
    rootId: entry.id,
    name: entry.name,
    kind: "FILE",
    mimeType: entry.mimeType,
    size: saved.size || entry.size,
    pinnedAt: new Date().toISOString(),
    localUri: saved.localUri,
  };
  const next = [...getOfflineEntries().filter((item) => item.id !== entry.id), record];
  writeJson(PINS_KEY, next);
}

async function collectFolderPlan(
  folder: FileEntryDTO,
  parentId: string | null,
  rootId: string,
  pinnedAt: string,
  records: OfflineEntry[],
  files: OfflineEntry[],
): Promise<void> {
  records.push({
    id: folder.id,
    parentId,
    rootId,
    name: folder.name,
    kind: "FOLDER",
    mimeType: null,
    size: 0,
    pinnedAt,
  });
  const listing = await apiFetch<FolderListingDTO>(
    `/files?parentId=${encodeURIComponent(folder.id)}`,
  );
  for (const item of listing.items) {
    if (item.kind === "FOLDER") {
      await collectFolderPlan(item, folder.id, rootId, pinnedAt, records, files);
    } else {
      const record: OfflineEntry = {
        id: item.id,
        parentId: folder.id,
        rootId,
        name: item.name,
        kind: "FILE",
        mimeType: item.mimeType,
        size: item.size,
        pinnedAt,
      };
      records.push(record);
      files.push(record);
    }
  }
}

export async function pinCloudFolder(
  folder: FileEntryDTO,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const existing = getOfflineEntries();
  if (existing.some((item) => item.rootId === folder.id)) return;

  const pinnedAt = new Date().toISOString();
  const records: OfflineEntry[] = [];
  const files: OfflineEntry[] = [];
  await collectFolderPlan(folder, folder.parentId, folder.id, pinnedAt, records, files);

  const savedUris: string[] = [];
  try {
    let done = 0;
    onProgress?.(0, files.length);
    for (const file of files) {
      const data = await apiFetch<DownloadUrlDTO>(`/files/${file.id}/download`);
      const saved = await localFiles.saveDownloadToOffline({
        url: data.url,
        fileId: file.id,
        name: file.name,
        headers: {},
      });
      file.localUri = saved.localUri;
      file.size = saved.size || file.size;
      savedUris.push(saved.localUri);
      done += 1;
      onProgress?.(done, files.length);
    }
  } catch (error) {
    for (const uri of savedUris) {
      await localFiles.deleteOfflineFile(uri).catch(() => undefined);
    }
    throw error;
  }

  const next = [...getOfflineEntries(), ...records];
  writeJson(PINS_KEY, next);
}

export async function pinCloudEntry(
  entry: FileEntryDTO,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (entry.kind === "FOLDER") return pinCloudFolder(entry, onProgress);
  return pinCloudFile(entry);
}

export async function unpinOfflineRoot(rootId: string): Promise<void> {
  const entries = getOfflineEntries();
  const toRemove = entries.filter((entry) => entry.rootId === rootId);
  for (const entry of toRemove) {
    if (entry.localUri) {
      await localFiles.deleteOfflineFile(entry.localUri).catch(() => undefined);
    }
  }
  writeJson(
    PINS_KEY,
    entries.filter((entry) => entry.rootId !== rootId),
  );
}

// ---------- Offline queues ----------

export function getQueuedUploadJobs(): QueuedUploadJob[] {
  const jobs = readJson<QueuedUploadJob[]>(UPLOAD_QUEUE_KEY, []);
  return Array.isArray(jobs) ? jobs : [];
}

export function addQueuedUploadJob(
  entries: LocalEntry[],
  parentId: string | null,
): QueuedUploadJob {
  const job: QueuedUploadJob = {
    id: localId(),
    entries,
    parentId,
    createdAt: new Date().toISOString(),
  };
  writeJson(UPLOAD_QUEUE_KEY, [...getQueuedUploadJobs(), job]);
  return job;
}

export function setQueuedUploadJobs(jobs: QueuedUploadJob[]): void {
  writeJson(UPLOAD_QUEUE_KEY, jobs);
}

export function removeQueuedUploadJob(id: string): void {
  writeJson(
    UPLOAD_QUEUE_KEY,
    getQueuedUploadJobs().filter((job) => job.id !== id),
  );
}

export function getQueuedDownloadJobs(): QueuedDownloadJob[] {
  const jobs = readJson<QueuedDownloadJob[]>(DOWNLOAD_QUEUE_KEY, []);
  return Array.isArray(jobs) ? jobs : [];
}

export function addQueuedDownloadJob(
  entry: FileEntryDTO,
  parentUri: string,
  label: string,
): QueuedDownloadJob {
  const job: QueuedDownloadJob = {
    id: localId(),
    kind: entry.kind === "FOLDER" ? "FOLDER" : "FILE",
    entry,
    parentUri,
    label,
    createdAt: new Date().toISOString(),
  };
  writeJson(DOWNLOAD_QUEUE_KEY, [...getQueuedDownloadJobs(), job]);
  return job;
}

export function setQueuedDownloadJobs(jobs: QueuedDownloadJob[]): void {
  writeJson(DOWNLOAD_QUEUE_KEY, jobs);
}

export function removeQueuedDownloadJob(id: string): void {
  writeJson(
    DOWNLOAD_QUEUE_KEY,
    getQueuedDownloadJobs().filter((job) => job.id !== id),
  );
}
