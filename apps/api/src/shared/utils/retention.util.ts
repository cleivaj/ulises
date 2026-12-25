const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Converte uma retenção em dias num instante de corte: tudo anterior a esse
 * instante pode ser apagado. Valores <= 0, NaN ou não finitos desligam a
 * limpeza (devolve null).
 */
export function resolveRetentionCutoff(days: number, now: Date = new Date()): Date | null {
  if (!Number.isFinite(days) || days <= 0) return null;
  return new Date(now.getTime() - days * DAY_MS);
}

/** Lê uma variável de ambiente numérica com fallback (inválida → fallback). */
export function readDaysEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}
