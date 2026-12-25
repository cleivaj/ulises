import { prisma } from "../../lib/prisma";
import { txStorage } from "./transaction.context";

// Executa `fn` dentro de uma transação. Todas as queries feitas via `prisma`
// (nos repositórios) são roteadas para o tx pelo txExtension (AsyncLocalStorage).
export function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      return txStorage.run({ tx, routing: false }, fn);
    },
    { maxWait: 5000, timeout: 30000 },
  );
}

// Reutiliza a transação já aberta, se existir (evita $transaction aninhado).
export function withOptionalTransaction<T>(fn: () => Promise<T>): Promise<T> {
  return txStorage.getStore() ? fn() : withTransaction(fn);
}
