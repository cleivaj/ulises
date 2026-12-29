import request from "supertest";
import { createApp } from "../app";

describe("Olimpo API (HTTP smoke, sem BD)", () => {
  const app = createApp();

  it("GET /api/v1/health", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body.payload).toMatchObject({ status: "ok", service: "olimpo-api" });
  });

  it("unknown route returns 404 envelope", async () => {
    const res = await request(app).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Route not found", errorCode: "NOT_FOUND", ok: false });
  });

  it("protected route without token returns 401", async () => {
    const res = await request(app).get("/api/v1/files");
    expect(res.status).toBe(401);
    expect(res.body.ok).toBe(false);
  });

  it("invalid body returns 400 with field details", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "", email: "not-email", password: "123" });
    expect(res.status).toBe(400);
    expect(res.body.ok).toBe(false);
    expect(Array.isArray(res.body.details)).toBe(true);
  });

  it("returns 400 INVALID_BODY for malformed JSON", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send("{ not valid json");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      message: "Invalid JSON body",
      errorCode: "INVALID_BODY",
      ok: false,
    });
  });

  it("returns 413 PAYLOAD_TOO_LARGE above the JSON limit", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "a@b.c", password: "x".repeat(1_200_000) });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ errorCode: "PAYLOAD_TOO_LARGE", ok: false });
  });

  it("sends baseline security headers (helmet)", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"] ?? res.headers["content-security-policy"]).toBeTruthy();
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["cache-control"]).toContain("no-store");
  });

  it("GET /auth/config reports public registration status", async () => {
    const previous = process.env.REGISTRATION_ENABLED;
    try {
      delete process.env.REGISTRATION_ENABLED;
      let res = await request(app).get("/api/v1/auth/config");
      expect(res.status).toBe(200);
      expect(res.body.payload).toEqual({ registrationEnabled: true });

      process.env.REGISTRATION_ENABLED = "false";
      res = await request(app).get("/api/v1/auth/config");
      expect(res.body.payload).toEqual({ registrationEnabled: false });
    } finally {
      if (previous === undefined) delete process.env.REGISTRATION_ENABLED;
      else process.env.REGISTRATION_ENABLED = previous;
    }
  });
});
