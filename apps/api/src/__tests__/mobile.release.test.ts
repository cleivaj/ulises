import request from "supertest";
import { createApp } from "../app";

describe("GET /api/v1/mobile/latest (metadados da APK Android)", () => {
  const app = createApp();
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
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
        apkUrl: "https://github.com/cleivaj/ulises/releases/download/android-latest/Ulises.apk",
        notes: "APK Android v0.2.0 (build 2000)",
        publishedAt: "2026-12-29T11:43:43.814Z",
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "follow" });
  });
});
