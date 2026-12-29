import request from "supertest";
import { createApp } from "../app";

describe("GET /api/v1/mobile/latest (metadados da APK Android)", () => {
  const app = createApp();
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("lê a release rolling android-latest + latest.json", async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/releases/tags/android-latest")) {
        return new Response(
          JSON.stringify({
            assets: [
              {
                name: "Ulises.apk",
                browser_download_url: "https://example.com/Ulises.apk",
              },
              {
                name: "latest.json",
                browser_download_url: "https://example.com/latest.json",
              },
            ],
            body: "Release notes",
            published_at: "2026-12-29T10:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://example.com/latest.json") {
        return new Response(
          JSON.stringify({
            version: "0.1.1",
            build: 1001,
            publishedAt: "2026-12-29T10:01:00Z",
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
        version: "0.1.1",
        build: 1001,
        apkUrl: "https://example.com/Ulises.apk",
        notes: "Release notes",
        publishedAt: "2026-12-29T10:01:00Z",
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
