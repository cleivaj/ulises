// Copia o cliente Prisma gerado (JS + d.ts + runtime WASM) para dist/ depois
// do `tsc`, para que `node dist/index.js` e `node dist/worker.js` funcionem
// sem ts-node. O Prisma gera ficheiros .js que o tsc não emite (allowJs off).
import { cpSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "src/generated");
const destination = resolve(root, "dist/generated");

if (!existsSync(source)) {
  console.error("src/generated não existe — corre `npx prisma generate` antes do build.");
  process.exit(1);
}

cpSync(source, destination, { recursive: true });
console.log(`Copied Prisma client: ${source} -> ${destination}`);
