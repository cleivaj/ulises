"use client";

import { useEffect, useState } from "react";
import type { FileEntryDTO, ThumbnailDTO } from "@ulises/shared";
import { apiFetch } from "@/lib/api";
import { FileTypeIcon } from "./FileTypeIcon";

type ThumbItem = Pick<FileEntryDTO, "id" | "kind" | "mimeType" | "name" | "updatedAt">;

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "tif", "tiff"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "mkv", "avi", "ogv", "mpeg", "mpg", "3gp"]);
const URL_TTL_MS = 8 * 60 * 1000;

// Cache module-level das URLs (pré-assinadas, válidas ~10 min) por entry+updatedAt.
const thumbCache = new Map<string, { url: string; expiresAt: number }>();

function mightHaveThumbnail(item: ThumbItem): boolean {
  if (item.kind !== "FILE") return false;
  const mime = (item.mimeType ?? "").toLowerCase();
  if (mime === "image/svg+xml") return false;
  if (mime.startsWith("image/") || mime.startsWith("video/") || mime === "application/pdf") {
    return true;
  }
  const ext = item.name.includes(".") ? item.name.split(".").pop()!.toLowerCase() : "";
  return IMAGE_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext) || ext === "pdf";
}

/**
 * Mostra a thumbnail gerada pelo worker para imagens; enquanto está PENDING
 * faz polling curto e, em qualquer outro estado/erro, cai no ícone do tipo.
 */
export function FileThumbnail({
  item,
  iconSize = 20,
  thumbSize = 36,
}: {
  item: ThumbItem;
  iconSize?: number;
  thumbSize?: number;
}) {
  const cacheKey = `${item.id}:${item.updatedAt}`;
  const eligible = mightHaveThumbnail(item);
  const [url, setUrl] = useState<string | null>(() => {
    const cached = thumbCache.get(cacheKey);
    return cached && cached.expiresAt > Date.now() ? cached.url : null;
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!eligible) {
      setUrl(null);
      return;
    }
    const cached = thumbCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      setUrl(cached.url);
      setFailed(false);
      return;
    }
    thumbCache.delete(cacheKey);

    let cancelled = false;
    let timer: number | undefined;
    let attempts = 0;
    setUrl(null);
    setFailed(false);

    const poll = async () => {
      attempts += 1;
      try {
        const data = await apiFetch<ThumbnailDTO>(`/files/${item.id}/thumbnail`);
        if (cancelled) return;
        if (data.status === "READY" && data.url) {
          thumbCache.set(cacheKey, { url: data.url, expiresAt: Date.now() + URL_TTL_MS });
          setUrl(data.url);
          return;
        }
        if (data.status === "PENDING" || data.status === "PROCESSING") {
          if (attempts < 6) {
            timer = window.setTimeout(() => void poll(), attempts < 2 ? 700 : 1800);
          }
        }
      } catch {
        // 401/404/rede: fica o ícone do tipo
      }
    };
    void poll();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, eligible, item.id]);

  if (url && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => {
          thumbCache.delete(cacheKey);
          setFailed(true);
        }}
        className="rounded-lg object-cover"
        style={{ width: thumbSize, height: thumbSize }}
      />
    );
  }

  return <FileTypeIcon item={item} size={iconSize} />;
}
