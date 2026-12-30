import type { ApiEnvelope, ApiErrorEnvelope, AuthPayloadDTO } from "@ulises/shared";
import {
  clearSession,
  getSession,
  getWorkspaceId,
  setSession,
} from "./session";
import { parseContentDispositionFilename, triggerBlobDownload } from "./download";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1"
).replace(/\/+$/, "");

export interface ApiFieldError {
  field: string;
  message: string;
  code: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly errorCode: string | null = null,
    public readonly details?: ApiFieldError[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Envia Authorization (default: true). */
  auth?: boolean;
  /** Envia X-Workspace-Id (default: true). */
  workspace?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function redirectToLogin(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname.startsWith("/login") || window.location.pathname.startsWith("/register")) {
    return;
  }
  window.location.replace("/login/");
}

// Single-flight: vários 401 em paralelo só fazem um refresh.
let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const session = getSession();
    if (!session?.refreshToken) return false;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
        cache: "no-store",
      });
      if (!res.ok) return false;
      const json = (await res.json()) as ApiEnvelope<AuthPayloadDTO>;
      if (!json?.payload?.token) return false;
      setSession(json.payload);
      return true;
    } catch {
      return false;
    } finally {
      // Liberta no próximo tick para que chamadas concorrentes reaproveitem.
      setTimeout(() => {
        refreshInFlight = null;
      }, 0);
    }
  })();

  return refreshInFlight;
}

function buildHeaders(options: {
  auth: boolean;
  workspace: boolean;
  json: boolean;
  extra?: Record<string, string>;
}): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.json) headers["Content-Type"] = "application/json";
  if (options.auth) {
    const session = getSession();
    if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  }
  if (options.workspace) {
    const workspaceId = getWorkspaceId();
    if (workspaceId) headers["X-Workspace-Id"] = workspaceId;
  }
  return { ...headers, ...options.extra };
}

async function fetchWithRefresh(
  path: string,
  init: { method: string; headers: () => Record<string, string>; body?: BodyInit; auth: boolean },
  signal?: AbortSignal,
): Promise<Response> {
  // Reconstrói headers em cada tentativa para usar o token renovado após refresh.
  const doRequest = () =>
    fetch(`${API_URL}${path}`, {
      method: init.method,
      headers: init.headers(),
      body: init.body,
      signal,
      cache: "no-store",
    });

  let res = await doRequest();
  if (res.status === 401 && init.auth) {
    const refreshed = await refreshSession();
    if (refreshed) {
      res = await doRequest();
    } else {
      clearSession();
      redirectToLogin();
    }
  }
  return res;
}

async function readErrorEnvelope(res: Response): Promise<Partial<ApiErrorEnvelope> | null> {
  try {
    return (await res.json()) as Partial<ApiErrorEnvelope>;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const {
    method = "GET",
    body,
    auth = true,
    workspace = true,
    headers: extraHeaders,
    signal,
  } = options;

  const headers = () =>
    buildHeaders({
      auth,
      workspace,
      json: body !== undefined,
      extra: extraHeaders,
    });

  const res = await fetchWithRefresh(
    path,
    {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      auth,
    },
    signal,
  );

  let json: ApiEnvelope<T> | ApiErrorEnvelope | null = null;
  try {
    json = (await res.json()) as ApiEnvelope<T> | ApiErrorEnvelope;
  } catch {
    json = null;
  }

  const isErrorEnvelope =
    json !== null && ("ok" in json ? json.ok === false : false);

  if (!res.ok || isErrorEnvelope) {
    const errorEnvelope = json as Partial<ApiErrorEnvelope> | null;
    throw new ApiError(
      errorEnvelope?.message || `Request failed (${res.status})`,
      res.status,
      errorEnvelope?.errorCode ?? null,
      errorEnvelope?.details,
    );
  }

  return ((json as ApiEnvelope<T> | null)?.payload ?? null) as T;
}

/**
 * Descarrega um ficheiro binário de um endpoint autenticado da API (ex.: ZIP de
 * uma pasta), com refresh automático de token, e dispara o download no browser.
 */
export async function downloadFromApi(path: string, fallbackName: string): Promise<void> {
  const res = await fetchWithRefresh(path, {
    method: "GET",
    headers: () => buildHeaders({ auth: true, workspace: true, json: false }),
    auth: true,
  });

  if (!res.ok) {
    const errorEnvelope = await readErrorEnvelope(res);
    throw new ApiError(
      errorEnvelope?.message || `Download failed (${res.status})`,
      res.status,
      errorEnvelope?.errorCode ?? null,
    );
  }

  const blob = await res.blob();
  const fileName =
    parseContentDispositionFilename(res.headers.get("content-disposition")) ?? fallbackName;
  await triggerBlobDownload(blob, fileName);
}

/** Lê texto de um endpoint autenticado da API (preview inline sem CORS do R2). */
export async function apiFetchText(path: string): Promise<string> {
  const res = await fetchWithRefresh(path, {
    method: "GET",
    headers: () => buildHeaders({ auth: true, workspace: true, json: false }),
    auth: true,
  });
  if (!res.ok) {
    const errorEnvelope = await readErrorEnvelope(res);
    throw new ApiError(
      errorEnvelope?.message || `Request failed (${res.status})`,
      res.status,
      errorEnvelope?.errorCode ?? null,
    );
  }
  return res.text();
}

/**
 * PUT de bytes para a API (proxy de upload). Evita CORS do bucket R2 em
 * WebViews nativas (Android/Tauri); usa XHR para manter o progresso.
 */
export function putBlobToApi(
  path: string,
  body: Blob,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const attempt = (retry: boolean): Promise<void> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", `${API_URL}${path}`);
      const headers = buildHeaders({
        auth: true,
        workspace: true,
        json: false,
        extra: { "Content-Type": "application/octet-stream" },
      });
      for (const [key, value] of Object.entries(headers)) {
        xhr.setRequestHeader(key, value);
      }
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(event.loaded / event.total);
        }
      };
      xhr.onload = async () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
          return;
        }
        if (xhr.status === 401 && retry) {
          const refreshed = await refreshSession();
          if (!refreshed) {
            clearSession();
            redirectToLogin();
            reject(new ApiError("Session expired", 401, "INVALID_TOKEN"));
            return;
          }
          attempt(false).then(resolve, reject);
          return;
        }
        let message = `Upload failed (HTTP ${xhr.status})`;
        try {
          const json = JSON.parse(xhr.responseText) as { message?: string };
          if (json?.message) message = json.message;
        } catch {
          // resposta não-JSON
        }
        reject(new ApiError(message, xhr.status));
      };
      xhr.onerror = () =>
        reject(new ApiError("Network error while uploading to server", 0));
      xhr.onabort = () => reject(new ApiError("Upload cancelled", 0));
      xhr.send(body);
    });
  return attempt(true);
}

/** PUT direto para o URL pré-assinado do storage, com progresso (XHR). */
export function putToPresignedUrl(
  url: string,
  headers: Record<string, string>,
  body: Blob,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Storage rejected the upload (HTTP ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error while uploading to storage"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    xhr.send(body);
  });
}

/** SHA-256 opcional (Web Crypto) para dedupe; ignorado em contextos sem crypto.subtle. */
export async function sha256OfFile(file: File): Promise<string | undefined> {
  const MAX_HASH_BYTES = 64 * 1024 * 1024;
  if (file.size > MAX_HASH_BYTES || typeof crypto === "undefined" || !crypto.subtle) {
    return undefined;
  }
  try {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return undefined;
  }
}
