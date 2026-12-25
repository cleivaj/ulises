import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma";
import { tenantExtension } from "../shared/prisma/tenant.extension";
import { txExtension } from "../shared/prisma/transaction.context";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const basePrisma = new PrismaClient({ adapter });

// Extensões: isolamento de tenant (workspaceId automático) + contexto de transação.
export const prisma = basePrisma.$extends(tenantExtension).$extends(txExtension);
