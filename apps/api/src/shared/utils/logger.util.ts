type LogMeta = Record<string, unknown>;

function write(level: "info" | "warn" | "error", message: string, meta?: LogMeta | Error): void {
  const timestamp = new Date().toISOString();
  const isError = meta instanceof Error;
  const payload = {
    level,
    timestamp,
    message,
    ...(isError
      ? { error: { name: meta.name, message: meta.message, stack: meta.stack } }
      : meta),
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  log(level: "info" | "warn" | "error", message: string, meta?: LogMeta | Error): void {
    write(level, message, meta);
  },
  info(message: string, meta?: LogMeta): void {
    write("info", message, meta);
  },
  warn(message: string, meta?: LogMeta): void {
    write("warn", message, meta);
  },
  error(message: string, error?: unknown, meta?: LogMeta): void {
    if (error instanceof Error) write("error", message, { ...meta, error: { name: error.name, message: error.message, stack: error.stack } });
    else write("error", message, { ...meta, error });
  },
};
