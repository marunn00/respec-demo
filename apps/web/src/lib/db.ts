import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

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
