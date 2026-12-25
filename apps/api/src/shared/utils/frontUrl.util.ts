/** Base pública dos clientes web (sem barra final). Usada em links de partilha/convite. */
export function getFrontUrl(): string {
  return (process.env.FRONT_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}
