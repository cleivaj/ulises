import { RequestHandler } from "express";

export interface RateLimitOptions {
  /** Janela deslizante em ms. */
  windowMs: number;
  /** Máximo de pedidos por chave dentro da janela. */
  max: number;
  /** Injetável nos testes. */
  now?: () => number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Rate limiter em memória (fixed window por IP) — suficiente para uma única
 * instância. Em produção multi-instância, trocar por um store partilhado
 * (Redis) mantendo a mesma interface de middleware.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const { windowMs, max } = options;
  const now = options.now ?? (() => Date.now());
  const buckets = new Map<string, Bucket>();
  let lastSweep = now();

  const sweep = (current: number): void => {
    if (current - lastSweep < windowMs && buckets.size < 10_000) return;
    lastSweep = current;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= current) buckets.delete(key);
    }
  };

  return (req, res, next) => {
    const current = now();
    sweep(current);

    const key = req.ip || req.socket?.remoteAddress || "unknown";
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const remaining = Math.max(0, max - bucket.count);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - current) / 1000));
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
}
