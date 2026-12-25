import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileText,
  FileVideo,
  Folder,
} from "lucide-react";
import type { FileEntryDTO } from "@ulises/shared";

type IconItem = Pick<FileEntryDTO, "kind" | "mimeType" | "name">;

export function FileTypeIcon({ item, size = 20 }: { item: IconItem; size?: number }) {
  if (item.kind === "FOLDER") {
    return <Folder size={size} className="shrink-0 text-amber-500" fill="currentColor" fillOpacity={0.16} />;
  }

  const mime = item.mimeType ?? "";
  const ext = item.name.includes(".") ? item.name.split(".").pop()?.toLowerCase() ?? "" : "";

  if (mime.startsWith("image/")) {
    return <FileImage size={size} className="shrink-0 text-emerald-500" />;
  }
  if (mime.startsWith("video/")) {
    return <FileVideo size={size} className="shrink-0 text-violet-500" />;
  }
  if (mime.startsWith("audio/")) {
    return <FileAudio size={size} className="shrink-0 text-pink-500" />;
  }
  if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz"].includes(ext)) {
    return <FileArchive size={size} className="shrink-0 text-amber-600" />;
  }
  if (["js", "ts", "tsx", "jsx", "json", "html", "css", "py", "rs", "go", "java", "sh", "yml", "yaml", "sql"].includes(ext)) {
    return <FileCode size={size} className="shrink-0 text-sky-500" />;
  }
  if (mime.startsWith("text/") || ["pdf", "doc", "docx", "odt", "rtf", "md", "txt", "csv", "xls", "xlsx"].includes(ext)) {
    return <FileText size={size} className="shrink-0 text-rose-500" />;
  }
  return <File size={size} className="shrink-0 text-slate-400" />;
}
