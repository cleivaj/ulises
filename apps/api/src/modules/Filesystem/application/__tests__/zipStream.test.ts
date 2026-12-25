import { Readable } from "node:stream";
import { ZipService } from "../../infrastructure/services/Zip.service";
import type { ZipSource } from "../../domain/services/IZip.service";

async function consume(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe("ZipService (bounded concurrency)", () => {
  it("opens sources lazily, one at a time, and produces a valid ZIP", async () => {
    const zip = new ZipService();
    let opens = 0;
    let active = 0;
    let maxActive = 0;

    const sources: ZipSource[] = [0, 1, 2].map((index) => ({
      path: `folder/file-${index}.txt`,
      open: async () => {
        opens += 1;
        active += 1;
        maxActive = Math.max(maxActive, active);
        let closed = false;
        const release = () => {
          if (closed) return;
          closed = true;
          active -= 1;
        };
        async function* generate() {
          try {
            for (let k = 0; k < 10; k++) {
              await new Promise((resolve) => setTimeout(resolve, 2));
              yield Buffer.from(`content-${index}-${k}\n`.repeat(40));
            }
          } finally {
            release();
          }
        }
        const stream = Readable.from(generate());
        stream.on("close", release);
        stream.on("error", release);
        return stream;
      },
    }));

    const archive = zip.createZip(sources);
    // No máximo a primeira fonte é aberta antes de o consumidor ler.
    expect(opens).toBeLessThanOrEqual(1);

    const buffer = await consume(archive);
    expect(opens).toBe(3);
    expect(maxActive).toBe(1);
    expect(buffer.length).toBeGreaterThan(100);
    // Assinatura local file header de um ZIP: "PK\x03\x04"
    expect(buffer.subarray(0, 2).toString("ascii")).toBe("PK");
  });

  it("stops opening sources when the consumer cancels the stream", async () => {
    const zip = new ZipService();
    let opens = 0;

    const sources: ZipSource[] = Array.from({ length: 6 }, (_, index) => ({
      path: `file-${index}.bin`,
      open: async () => {
        opens += 1;
        async function* generate() {
          for (let k = 0; k < 50; k++) {
            await new Promise((resolve) => setTimeout(resolve, 5));
            yield Buffer.alloc(2048, index);
          }
        }
        return Readable.from(generate());
      },
    }));

    const archive = zip.createZip(sources);
    await new Promise<void>((resolve) => {
      archive.once("data", () => {
        archive.destroy();
        resolve();
      });
    });
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(opens).toBeGreaterThanOrEqual(1);
    expect(opens).toBeLessThan(sources.length);
  });
});
