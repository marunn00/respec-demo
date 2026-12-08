import { Prisma, PrismaClient } from "@prisma/client";

import { isDevClockOverridden, now as clockNow } from "./life/clock";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * One clock (QA P0-3): while the dev clock is overridden, every new/updated row's
 * `createdAt` / `updatedAt` defaults to the dev-clock time instead of the DB's real `now()`,
 * so chat, meal, reading, task, agenda and diary timestamps all agree with the simulated day.
 * Explicit createdAt / updatedAt wins.
 */
function stampField(data: unknown, field: "createdAt" | "updatedAt"): void {
  if (!data || typeof data !== "object") return;
  if (Array.isArray(data)) {
    for (const d of data) stampField(d, field);
    return;
  }
  const row = data as Record<string, unknown>;
  if (row[field] === undefined) row[field] = clockNow();
}

function createClient(): PrismaClient {
  const base = new PrismaClient();
  let pragmasDone = false;
  let pragmasPromise: Promise<void> | null = null;

  const ensureSqlitePragmas = async () => {
    if (pragmasDone) return;
    if (!pragmasPromise) {
      pragmasPromise = (async () => {
        try {
          if (!process.env.VITEST) {
            await base.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
          }
          await base.$executeRawUnsafe("PRAGMA busy_timeout = 5000;");
          await base.$executeRawUnsafe("PRAGMA foreign_keys = ON;");
        } catch {
          // Ignore on non-SQLite or restricted targets
        } finally {
          pragmasDone = true;
        }
      })();
    }
    await pragmasPromise;
  };

  const extended = base.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          await ensureSqlitePragmas();
          return query(args);
        },
        async create({ model, args, query }) {
          await ensureSqlitePragmas();
          if (isDevClockOverridden()) {
            if (hasCreatedAt(model)) stampField(args.data, "createdAt");
            if (hasUpdatedAt(model)) stampField(args.data, "updatedAt");
          }
          return query(args);
        },
        async createMany({ model, args, query }) {
          await ensureSqlitePragmas();
          if (isDevClockOverridden()) {
            if (hasCreatedAt(model)) stampField(args.data, "createdAt");
            if (hasUpdatedAt(model)) stampField(args.data, "updatedAt");
          }
          return query(args);
        },
        async upsert({ model, args, query }) {
          await ensureSqlitePragmas();
          if (isDevClockOverridden()) {
            if (hasCreatedAt(model)) stampField(args.create, "createdAt");
            if (hasUpdatedAt(model)) {
              stampField(args.create, "updatedAt");
              stampField(args.update, "updatedAt");
            }
          }
          return query(args);
        },
        async update({ model, args, query }) {
          await ensureSqlitePragmas();
          if (isDevClockOverridden() && hasUpdatedAt(model)) {
            stampField(args.data, "updatedAt");
          }
          return query(args);
        },
        async updateMany({ model, args, query }) {
          await ensureSqlitePragmas();
          if (isDevClockOverridden() && hasUpdatedAt(model)) {
            stampField(args.data, "updatedAt");
          }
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
const MODELS_WITH_UPDATED_AT = new Set(
  Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === "updatedAt")).map((m) => m.name)
);

function hasCreatedAt(model: string): boolean {
  return MODELS_WITH_CREATED_AT.has(model);
}

function hasUpdatedAt(model: string): boolean {
  return MODELS_WITH_UPDATED_AT.has(model);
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
