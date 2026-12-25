import type { NextFunction, RequestHandler, Response } from "express";
import Redis from "ioredis";
import { logger } from "../utils/logger.util";

export interface RateLimitResult {
  count: number;
  resetAt: number;
}

export interface RateLimitStore {
  /** Conta um pedido dentro da janela; devolve contagem e fim da janela (epoch ms). */
  hit(key: string, windowMs: number, scope: string): RateLimitResult | Promise<RateLimitResult>;
  close?(): Promise<void> | void;
}

export interface RateLimitOptions {
  /** Janela em ms. */
  windowMs: number;
  /** Máximo de pedidos por chave dentro da janela. */
  max: number;
  /** Namespace lógico (ex.: "auth", "upload") para partilhar o store Redis sem colisões. */
  name?: string;
  /** Injetável nos testes. */
  now?: () => number;
  /** Store alternativo (testes). */
  store?: RateLimitStore;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/** Store em memória por processo (fallback e desenvolvimento sem Redis). */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep: number;

  constructor(private readonly now: () => number = () => Date.now()) {
    this.lastSweep = now();
  }

  hit(key: string, windowMs: number, scope: string): RateLimitResult {
    const current = this.now();
    this.sweep(current, windowMs);
    const bucketKey = `${scope}:${key}`;
    let bucket = this.buckets.get(bucketKey);
    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      this.buckets.set(bucketKey, bucket);
    }
    bucket.count += 1;
    return { count: bucket.count, resetAt: bucket.resetAt };
  }

  private sweep(current: number, windowMs: number): void {
    if (current - this.lastSweep < windowMs && this.buckets.size < 10_000) return;
    this.lastSweep = current;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= current) this.buckets.delete(key);
    }
  }
}

// INCR atómico + expiração da chave na primeira contagem da janela.
const REDIS_HIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {count, ttl}
`;

export interface RedisEvalClient {
  eval(script: string, numKeys: number, ...args: Array<string | number>): Promise<unknown>;
  quit?(): Promise<unknown>;
}

const REDIS_KEY_PREFIX = "ulises:rl";

/** Store Redis partilhável entre instâncias (contagem atómica por janela fixa). */
export class RedisRateLimitStore implements RateLimitStore {
  private readonly client: RedisEvalClient;
  private lastErrorLog = 0;

  constructor(clientOrUrl: string | RedisEvalClient) {
    if (typeof clientOrUrl === "string") {
      const client = new Redis(clientOrUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 1000,
        retryStrategy: (times: number) => Math.min(times * 250, 2000),
      });
      client.on("error", (error: Error) => {
        const now = Date.now();
        if (now - this.lastErrorLog < 30_000) return;
        this.lastErrorLog = now;
        logger.warn("Redis rate-limit store error", { error: error.message });
      });
      this.client = client as unknown as RedisEvalClient;
    } else {
      this.client = clientOrUrl;
    }
  }

  async hit(key: string, windowMs: number, scope: string): Promise<RateLimitResult> {
    const redisKey = `${REDIS_KEY_PREFIX}:${scope}:${key}`;
    const raw = await this.client.eval(REDIS_HIT_SCRIPT, 1, redisKey, windowMs);
    const values = Array.isArray(raw) ? raw : [0, windowMs];
    const count = Number(values[0] ?? 0);
    const ttl = Math.max(1, Number(values[1] ?? windowMs));
    return { count, resetAt: Date.now() + ttl };
  }

  async close(): Promise<void> {
    try {
      await this.client.quit?.();
    } catch {
      // ignore
    }
  }
}

let sharedRedisStore: RedisRateLimitStore | null = null;

function getSharedRedisStore(): RedisRateLimitStore | null {
  const url = process.env.RATE_LIMIT_REDIS_URL;
  if (!url) return null;
  if (!sharedRedisStore) sharedRedisStore = new RedisRateLimitStore(url);
  return sharedRedisStore;
}

/** Fecha a ligação Redis partilhada (chamado no shutdown da API). */
export async function closeRateLimitStore(): Promise<void> {
  if (!sharedRedisStore) return;
  const store = sharedRedisStore;
  sharedRedisStore = null;
  await store.close();
}

/**
 * Rate limiter por IP (janela fixa). Usa Redis quando `RATE_LIMIT_REDIS_URL`
 * está definido (multi-instância) e cai para memória local se o Redis falhar
 * — disponibilidade acima de precisão estrita no limite.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const { windowMs, max, name = "default", now = () => Date.now() } = options;
  const memoryStore = new MemoryRateLimitStore(now);
  const redisStore = options.store ? null : getSharedRedisStore();
  const primaryStore: RateLimitStore = options.store ?? redisStore ?? memoryStore;

  const apply = (res: Response, next: NextFunction, result: RateLimitResult): void => {
    const remaining = Math.max(0, max - result.count);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));

    if (result.count > max) {
      const retryAfter = Math.max(1, Math.ceil((result.resetAt - now()) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).json({
        message: `Too many requests. Try again in ${retryAfter}s.`,
        errorCode: "RATE_LIMITED",
        ok: false,
      });
      return;
    }

    next();
  };

  let warnedFallback = false;
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";

    const onFailure = (error: unknown): void => {
      if (!warnedFallback) {
        warnedFallback = true;
        logger.warn("Rate-limit store failed; using in-memory fallback", {
          scope: name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      try {
        apply(res, next, memoryStore.hit(ip, windowMs, name));
      } catch {
        next();
      }
    };

    try {
      const result = primaryStore.hit(ip, windowMs, name);
      if (result instanceof Promise) {
        result.then((value) => apply(res, next, value)).catch(onFailure);
      } else {
        apply(res, next, result);
      }
    } catch (error) {
      onFailure(error);
    }
  };
}
