import { Prisma, PrismaClient } from "@prisma/client";

import { isDevClockOverridden, now as clockNow } from "./life/clock";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * One clock (QA P0-3): while the dev clock is overridden, every new row's `createdAt`
 * defaults to the dev-clock time instead of the DB's real `now()`, so chat, meal, reading,
 * task and diary timestamps all agree with the simulated day. Explicit createdAt wins.
 */
function stampCreatedAt(data: unknown): void {
  if (!data || typeof data !== "object") return;
  if (Array.isArray(data)) {
    for (const d of data) stampCreatedAt(d);
    return;
  }
  const row = data as Record<string, unknown>;
  if (row.createdAt === undefined) row.createdAt = clockNow();
}

function createClient(): PrismaClient {
  const base = new PrismaClient();
  const extended = base.$extends({
    query: {
      $allModels: {
        async create({ model, args, query }) {
          if (isDevClockOverridden() && hasCreatedAt(model)) stampCreatedAt(args.data);
          return query(args);
        },
        async createMany({ model, args, query }) {
          if (isDevClockOverridden() && hasCreatedAt(model)) stampCreatedAt(args.data);
          return query(args);
        },
        async upsert({ model, args, query }) {
          if (isDevClockOverridden() && hasCreatedAt(model)) stampCreatedAt(args.create);
          return query(args);
        },
      },
    },
  });
  // The extension only adds a query hook; the client surface is unchanged.
  return extended as unknown as PrismaClient;
}

const MODELS_WITH_CREATED_AT = new Set(
  Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === "createdAt")).map((m) => m.name)
);

function hasCreatedAt(model: string): boolean {
  return MODELS_WITH_CREATED_AT.has(model);
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

function isRetryableSqliteConflict(
  err: unknown,
  retryOnUnique = false
): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = "code" in err ? (err as { code?: string }).code : undefined;
  if (code === "P2034") return true;
  if (retryOnUnique && code === "P2002") return true;
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes("SQLITE_BUSY") ||
    message.includes("database is locked") ||
    message.includes("Transaction API error") ||
    (retryOnUnique && message.includes("Unique constraint failed"))
  );
}

/** Runs a Prisma SQLite interactive transaction with backoff retries on lock conflicts. */
export async function runSqliteTx<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  opts?: { maxAttempts?: number; retryOnUnique?: boolean }
): Promise<T> {
  const maxAttempts = opts?.maxAttempts ?? 8;
  const retryOnUnique = opts?.retryOnUnique ?? false;

  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(fn);
    } catch (err) {
      if (
        attempt < maxAttempts - 1 &&
        isRetryableSqliteConflict(err, retryOnUnique)
      ) {
        await new Promise((r) => setTimeout(r, 15 + attempt * 15));
        continue;
      }
      throw err;
    }
  }
}
