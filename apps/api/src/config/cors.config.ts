import cors, { CorsOptions } from "cors";

/**
 * CORS_ORIGINS (opcional): lista separada por vírgulas de origens permitidas
 * (ex.: "https://app.example.com,capacitor://localhost,https://localhost").
 * Sem a variável, reflete qualquer origem (dev/local e apps Capacitor).
 */
export function parseCorsOrigins(value: string | undefined): string[] | null {
  const origins = (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : null;
}

const allowedOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

export const corsMiddleware = cors({
  origin: allowedOrigins ?? true,
  methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Cache-Control",
    "Accept",
    "Origin",
    "X-Workspace-Id",
    "X-Share-Token",
  ],
  exposedHeaders: [
    "Content-Disposition",
    "Retry-After",
    "RateLimit-Limit",
    "RateLimit-Remaining",
    "RateLimit-Reset",
  ],
  // A autenticação usa Bearer tokens (não cookies), por isso não expomos
  // credenciais cross-origin. Ativar apenas se no futuro houver cookies.
  credentials: false,
});
