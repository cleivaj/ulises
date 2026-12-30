import request from "supertest";
import { createApp } from "../app";

describe("GET /api/v1/mobile/latest + /mobile/apk", () => {
  const app = createApp();
  const originalFetch = global.fetch;
  const originalFrontUrl = process.env.FRONT_URL;

  beforeEach(() => {
    process.env.FRONT_URL = "https://ulises.cleiva.dev";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalFrontUrl === undefined) delete process.env.FRONT_URL;
    else process.env.FRONT_URL = originalFrontUrl;
  });

  it("lê latest.json diretamente da release android-latest (sem API GitHub)", async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (
        url ===
        "https://github.com/cleivaj/ulises/releases/download/android-latest/latest.json"
      ) {
        return new Response(
          JSON.stringify({
            version: "0.2.0",
            build: 2000,
            variant: "release",
            publishedAt: "2026-12-29T11:43:43.814Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await request(app).get("/api/v1/mobile/latest");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: null,
      payload: {
        version: "0.2.0",
        build: 2000,
        apkUrl: "https://ulises.cleiva.dev/api/v1/mobile/apk",
        notes: "APK Android v0.2.0 (build 2000)",
        publishedAt: "2026-12-29T11:43:43.814Z",
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "follow" });
  });

  it("serve a APK pelo próprio Express em /mobile/apk", async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/latest.json")) {
        return new Response(
          JSON.stringify({ version: "0.6.0", build: 6000, publishedAt: "2026-12-29T16:19:12.704Z" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://github.com/cleivaj/ulises/releases/download/android-latest/Ulises.apk") {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "Content-Type": "application/vnd.android.package-archive" },
        });
      }
      return new Response("not found", { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await request(app)
      .get("/api/v1/mobile/apk")
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/vnd.android.package-archive");
    expect(res.headers["content-disposition"]).toMatch(/filename="Ulises-[^"]+\.apk"/);
    expect(Buffer.from(res.body).equals(Buffer.from([1, 2, 3, 4]))).toBe(true);
  });

  it("expõe /desktop/latest e serve o AppImage pelo Express", async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/desktop-latest/latest.json")) {
        return new Response(
          JSON.stringify({
            version: "0.7.3",
            publishedAt: "2026-12-30T10:00:00Z",
            assets: { appimage: "Ulises-Linux.AppImage" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/desktop-latest/Ulises-Linux.AppImage")) {
        return new Response(new Uint8Array([5, 6, 7]), {
          status: 200,
          headers: { "Content-Type": "application/octet-stream", "Content-Length": "3" },
        });
      }
      return new Response("not found", { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const latest = await request(app).get("/api/v1/desktop/latest");
    expect(latest.status).toBe(200);
    expect(latest.body.payload).toMatchObject({
      version: "0.7.3",
      downloadUrl: "https://ulises.cleiva.dev/api/v1/desktop/appimage",
    });

    const image = await request(app)
      .get("/api/v1/desktop/appimage")
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => callback(null, Buffer.concat(chunks)));
      });
    expect(image.status).toBe(200);
    expect(image.headers["content-disposition"]).toContain(
      'filename="Ulises-0.7.3-x86_64.AppImage"',
    );
    expect(Buffer.from(image.body).equals(Buffer.from([5, 6, 7]))).toBe(true);
  });
});
