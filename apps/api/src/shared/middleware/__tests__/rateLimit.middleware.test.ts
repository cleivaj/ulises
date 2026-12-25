import type { NextFunction, Request, Response } from "express";
import { createRateLimiter } from "../rateLimit.middleware";

function makeReq(ip: string): Request {
  return { ip, socket: { remoteAddress: ip } } as unknown as Request;
}

function makeRes() {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader(name: string, value: string) {
      headers[name] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return { res, headers };
}

describe("createRateLimiter", () => {
  it("allows up to max requests then responds 429 with Retry-After", () => {
    let clock = 1_000_000;
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, now: () => clock });
    const { res, headers } = makeRes();
    const next = jest.fn() as NextFunction;

    limiter(makeReq("1.2.3.4"), res as unknown as Response, next);
    limiter(makeReq("1.2.3.4"), res as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(headers["RateLimit-Remaining"]).toBe("0");

    limiter(makeReq("1.2.3.4"), res as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(res.statusCode).toBe(429);
    expect(res.body).toMatchObject({ errorCode: "RATE_LIMITED", ok: false });
    expect(headers["Retry-After"]).toBe("60");

    // Passada a janela, o contador reinicia.
    clock += 60_001;
    limiter(makeReq("1.2.3.4"), res as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(3);
  });

  it("tracks each IP independently", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    const next = jest.fn() as NextFunction;
    const a = makeRes();
    const b = makeRes();

    limiter(makeReq("10.0.0.1"), a.res as unknown as Response, next);
    limiter(makeReq("10.0.0.2"), b.res as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(a.res.statusCode).toBe(0);
    expect(b.res.statusCode).toBe(0);
  });
});
