import type { NextFunction, Request, Response } from "express";
import {
  createRateLimiter,
  MemoryRateLimitStore,
  RedisRateLimitStore,
  type RateLimitStore,
} from "../rateLimit.middleware";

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

  it("falls back to in-memory limits when the store fails", async () => {
    const failingStore: RateLimitStore = {
      hit: async () => {
        throw new Error("redis down");
      },
    };
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, store: failingStore });
    const { res } = makeRes();
    const next = jest.fn() as NextFunction;
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);

    limiter(makeReq("9.9.9.9"), res as unknown as Response, next);
    limiter(makeReq("9.9.9.9"), res as unknown as Response, next);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(429);
    warn.mockRestore();
  });

  it("supports an async store (Redis path) and sets headers", async () => {
    const resetAt = Date.now() + 30_000;
    const asyncStore: RateLimitStore = {
      hit: async () => ({ count: 2, resetAt }),
    };
    const limiter = createRateLimiter({ windowMs: 60_000, max: 5, store: asyncStore });
    const { res, headers } = makeRes();
    const next = jest.fn() as NextFunction;

    limiter(makeReq("7.7.7.7"), res as unknown as Response, next);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(next).toHaveBeenCalledTimes(1);
    expect(headers["RateLimit-Limit"]).toBe("5");
    expect(headers["RateLimit-Remaining"]).toBe("3");
  });
});

describe("MemoryRateLimitStore", () => {
  it("scopes counters by name when sharing one store", () => {
    const store = new MemoryRateLimitStore();
    expect(store.hit("1.1.1.1", 60_000, "auth").count).toBe(1);
    expect(store.hit("1.1.1.1", 60_000, "auth").count).toBe(2);
    expect(store.hit("1.1.1.1", 60_000, "upload").count).toBe(1);
  });
});

describe("RedisRateLimitStore", () => {
  it("runs the atomic Lua hit script with a scoped key", async () => {
    const evalMock = jest.fn(async () => [3, 59_000]);
    const store = new RedisRateLimitStore({ eval: evalMock } as unknown as {
      eval(script: string, numKeys: number, ...args: Array<string | number>): Promise<unknown>;
    });
    const result = await store.hit("1.2.3.4", 60_000, "auth");
    expect(evalMock).toHaveBeenCalledTimes(1);
    const call = evalMock.mock.calls[0] as unknown as [string, number, string, number];
    expect(call[0]).toContain("INCR");
    expect(call[0]).toContain("PEXPIRE");
    expect(call[1]).toBe(1);
    expect(call[2]).toBe("ulises:rl:auth:1.2.3.4");
    expect(call[3]).toBe(60_000);
    expect(result.count).toBe(3);
    expect(result.resetAt).toBeGreaterThan(Date.now() + 50_000);
  });
});
