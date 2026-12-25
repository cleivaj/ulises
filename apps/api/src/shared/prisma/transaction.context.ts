import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma } from "../../generated/prisma";
import { getTenantContext } from "../context/tenant.context";
import { applyTenantScoping, QueryArgs } from "./tenant.extension";

// Guarda o cliente de transação ativo (se houver) para o request atual.
// O `withTransaction` (transaction.manager) abre o scope; o txExtension
// enruta automaticamente as queries feitas via `prisma` para o `tx`.
export interface TxStore {
  tx: unknown;
  routing: boolean;
}

export const txStorage = new AsyncLocalStorage<TxStore>();

export const txExtension = Prisma.defineExtension({
  name: "transaction-context",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const store = txStorage.getStore();
        if (!store) return query(args);

        // Reentrância vinda do próprio tx: executa dentro da transação.
        if (store.routing) return query(args);

        store.routing = true;
        try {
          applyTenantScoping(model, operation, args as QueryArgs, getTenantContext());

          const txModel = store.tx as unknown as Record<
            string,
            Record<string, (txArgs: unknown) => Promise<unknown>>
          >;
          return await txModel[model][operation](args);
        } finally {
          store.routing = false;
        }
      },
    },
  },
});
