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
});
