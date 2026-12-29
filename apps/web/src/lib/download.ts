import { invokeTauriCommand, isNativePlatform, isTauriPlatform } from "./platform";

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function triggerBlobDownload(blob: Blob, fileName: string): Promise<void> {
  if (isTauriPlatform()) {
    const dataBase64 = await blobToBase64(blob);
    await invokeTauriCommand<string>("save_blob_to_downloads", {
      name: fileName,
      dataBase64,
    });
    return;
  }
  if (isNativePlatform()) {
    // Na WebView nativa um <a download> com blob: não descarrega; gravamos na
    // cache da app e abrimos a share sheet nativa (Guardar em Ficheiros, etc.).
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
    ]);
    const data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({
      path: `ulises/${fileName}`,
      data,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({ title: fileName, files: [written.uri] });
    return;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      return star[1].trim();
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}
