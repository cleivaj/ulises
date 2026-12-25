// Thumbnails para PDF (pdftoppm) e vídeo (ffmpeg). Requer ffmpeg e poppler-utils.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    return require("@ffmpeg-installer/ffmpeg").path || "ffmpeg";
  } catch {
    return "ffmpeg";
  }
}

const BASE = (process.env.API_URL ?? "http://localhost:3001/api/v1").replace(/\/+$/, "");
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
  console.log(`ok - ${message}`);
};

const email = `media-${Date.now()}@example.com`;
const reg = await fetch(`${BASE}/auth/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "Media", email, password: "supersecret123", workspaceName: "Media WS" }),
}).then((r) => r.json());
const token = reg.payload.token;
const ws = (
  await fetch(`${BASE}/workspaces`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
).payload[0].id;
const headers = {
  Authorization: `Bearer ${token}`,
  "X-Workspace-Id": ws,
  "Content-Type": "application/json",
};

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json.payload;
}

async function upload(name, content, mimeType) {
  const presign = await api("POST", "/files/upload/presign", { name, mimeType, size: content.length });
  const put = await fetch(presign.uploadUrl, { method: "PUT", headers: presign.headers, body: content });
  assert(put.ok, `PUT ${name}`);
  return api("POST", "/files/upload/complete", {
    uploadId: presign.uploadId,
    sha256: createHash("sha256").update(content).digest("hex"),
  });
}

async function waitForThumbnail(entryId, wanted, timeoutMs = 25000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await api("GET", `/files/${entryId}/thumbnail`);
    if (last.status === wanted) return last;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`thumbnail ${entryId} did not reach ${wanted}: ${JSON.stringify(last)}`);
}

const pdf = readFileSync(new URL("./fixtures/tiny.pdf", import.meta.url));
const pdfEntry = await upload("doc.pdf", pdf, "application/pdf");
const pdfThumb = await waitForThumbnail(pdfEntry.id, "READY");
assert(
  pdfThumb.height === 400 && pdfThumb.width > 250 && pdfThumb.width < 280,
  `PDF thumbnail READY ${pdfThumb.width}x${pdfThumb.height}`,
);
const pdfResponse = await fetch(pdfThumb.url);
assert(
  pdfResponse.ok && (pdfResponse.headers.get("content-type") ?? "").includes("image/webp"),
  "PDF thumbnail served as image/webp",
);

const tmp = mkdtempSync(join(tmpdir(), "ulises-media-smoke-"));
try {
  const videoPath = join(tmp, "clip.mp4");
  const generated = spawnSync(
    ffmpegPath(),
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=640x360:rate=10:duration=2",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "mpeg4",
      "-y",
      videoPath,
    ],
    { stdio: "inherit" },
  );
  assert(generated.status === 0, "ffmpeg generated sample video");
  const video = readFileSync(videoPath);
  const videoEntry = await upload("clip.mp4", video, "video/mp4");
  const videoThumb = await waitForThumbnail(videoEntry.id, "READY");
  assert(
    videoThumb.width === 400 && videoThumb.height === 225,
    `MP4 thumbnail READY ${videoThumb.width}x${videoThumb.height}`,
  );
  const videoResponse = await fetch(videoThumb.url);
  assert(videoResponse.ok, "MP4 thumbnail URL serves image");

  const badEntry = await upload("bad.mp4", Buffer.from("not a video file"), "video/mp4");
  const badThumb = await waitForThumbnail(badEntry.id, "FAILED", 30000);
  assert(badThumb.url === null, "corrupt video ends FAILED without url");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log("\nMEDIA THUMBNAIL SMOKE PASSED");
