import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Tunable operational parameters with documented defaults.
 * Every perceptual or timing bound is exposed here so callers/UI can adjust and audit it.
 */
export const WORKFRAME_TUNING = Object.freeze({
  // SQLite busy timeout: allows brief writer serialization without unbounded stalls.
  SQLITE_BUSY_TIMEOUT_MS: 3000,
  // Lock wait bound: guarantees liveness by aborting rather than hanging indefinitely.
  LOCK_ACQUIRE_TIMEOUT_MS: 2500,
  // External I/O concurrency wait bound.
  SEMAPHORE_ACQUIRE_TIMEOUT_MS: 3000,
  // Fast local LLM chat timeout: keeps interactive turns responsive before template fallback.
  LLM_TIMEOUT_MS: 8000,
  // External no-key open API (Open-Meteo / OSM Overpass) hard abort bound.
  CONNECTOR_TIMEOUT_MS: 3000,
  // Local optional app probe (ActivityWatch / AnkiConnect): fast fail when not installed.
  LOCAL_PROBE_TIMEOUT_MS: 500,
  // Zero hidden retries: 1 bounded attempt per tier -> immediate deterministic fallback.
  MAX_LLM_ATTEMPTS: 1,
  // Perceptual UI defaults (also exposed to web clients for user tuning).
  UI_LOADING_HINT_MS: 400,
  UI_TOAST_MS: 2400,
  UI_SPEECH_BUBBLE_MS: 5500,
  UI_PET_WALK_INTERVAL_MS: 4200,
});

export class WorkframeError extends Error {
  constructor(status, code, message, retryable = false, details = null) {
    super(message);
    this.name = "WorkframeError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

export function sha256Hex(input) {
  const raw = typeof input === "string" ? input : canonicalJson(input);
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Single injectable clock for deterministic date/recovery/mode verification.
 * Default timezone offset is KST (+09:00 = 540 minutes).
 */
export class VirtualClock {
  constructor({ baseMs = null, tzOffsetMinutes = 540 } = {}) {
    this.baseMs = baseMs;
    this.offsetMs = 0;
    this.tzOffsetMinutes = tzOffsetMinutes;
  }

  now() {
    const origin = this.baseMs === null ? Date.now() : this.baseMs;
    return new Date(origin + this.offsetMs);
  }

  nowMs() {
    return this.now().getTime();
  }

  iso() {
    return this.now().toISOString();
  }

  localDate(date = this.now()) {
    const shifted = new Date(date.getTime() + this.tzOffsetMinutes * 60_000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const d = String(shifted.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  localHour(date = this.now()) {
    const shifted = new Date(date.getTime() + this.tzOffsetMinutes * 60_000);
    return shifted.getUTCHours();
  }

  localWeekday(date = this.now()) {
    const shifted = new Date(date.getTime() + this.tzOffsetMinutes * 60_000);
    return shifted.getUTCDay(); // 0=Sun..6=Sat
  }

  setOffsetDays(days) {
    this.offsetMs = Number(days) * 86_400_000;
  }

  advanceMs(ms) {
    this.offsetMs += Number(ms);
  }

  reset() {
    this.offsetMs = 0;
  }
}

export const DEFAULT_LOCK_RANKS = Object.freeze({
  user: 10,
  pet: 20,
  profile: 25,
  routine: 30,
  session: 40,
  ledger: 50,
  outbox: 60,
});

function parseLockRank(key, ranks) {
  const prefix = String(key).split(":")[0];
  return ranks[prefix] ?? 999;
}

/**
 * Deadlock-free lock manager by construction:
 * - Every multi-key acquisition canonicalizes keys into a strict total order (rank, key).
 * - Because all callers acquire locks strictly in ascending canonical order, circular wait is impossible.
 * - Every wait is bounded by timeoutMs to guarantee liveness.
 */
export class OrderedLockManager {
  constructor({ ranks = DEFAULT_LOCK_RANKS, defaultTimeoutMs = WORKFRAME_TUNING.LOCK_ACQUIRE_TIMEOUT_MS } = {}) {
    this.ranks = ranks;
    this.defaultTimeoutMs = defaultTimeoutMs;
    this._chains = new Map();
    this.stats = { acquisitions: 0, multiLockCalls: 0, timeouts: 0, maxKeysPerCall: 0 };
  }

  canonicalizeKeys(keys) {
    const unique = [...new Set(keys.map(String))];
    unique.sort((a, b) => {
      const ra = parseLockRank(a, this.ranks);
      const rb = parseLockRank(b, this.ranks);
      if (ra !== rb) return ra - rb;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return unique;
  }

  async _acquireOne(key, deadlineMs) {
    const prev = this._chains.get(key) ?? Promise.resolve();
    let releaseSelf;
    const mine = new Promise((resolve) => {
      releaseSelf = resolve;
    });
    const tail = prev.then(() => mine);
    this._chains.set(key, tail);

    const remaining = Math.max(1, deadlineMs - Date.now());
    let timedOut = false;
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        this.stats.timeouts += 1;
        reject(new WorkframeError(503, "LOCK_TIMEOUT", `잠금 획득 시간이 초과되었습니다(${key}).`, true));
      }, remaining);
    });

    try {
      await Promise.race([prev, timeoutPromise]);
      clearTimeout(timer);
      return () => {
        releaseSelf();
        if (this._chains.get(key) === tail) {
          this._chains.delete(key);
        }
      };
    } catch (err) {
      clearTimeout(timer);
      if (timedOut) {
        // Release our slot in the chain once prev settles so waiting successors are never blocked.
        prev.finally(() => {
          releaseSelf();
          if (this._chains.get(key) === tail) {
            this._chains.delete(key);
          }
        });
      }
      throw err;
    }
  }

  async withLocks(keys, fn, { timeoutMs = this.defaultTimeoutMs } = {}) {
    const ordered = this.canonicalizeKeys(Array.isArray(keys) ? keys : [keys]);
    if (ordered.length === 0) return fn();
    const deadlineMs = Date.now() + timeoutMs;
    const releases = [];
    this.stats.acquisitions += 1;
    if (ordered.length > 1) this.stats.multiLockCalls += 1;
    if (ordered.length > this.stats.maxKeysPerCall) this.stats.maxKeysPerCall = ordered.length;

    try {
      for (const key of ordered) {
        const rel = await this._acquireOne(key, deadlineMs);
        releases.push(rel);
      }
      return await fn(ordered);
    } finally {
      for (let i = releases.length - 1; i >= 0; i -= 1) {
        releases[i]();
      }
    }
  }
}

/**
 * Bounded concurrency semaphore with hard timeout (Liveness guarantee for external I/O).
 */
export class BoundedSemaphore {
  constructor(maxConcurrent = 2, defaultTimeoutMs = WORKFRAME_TUNING.SEMAPHORE_ACQUIRE_TIMEOUT_MS) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
    this.defaultTimeoutMs = defaultTimeoutMs;
    this.active = 0;
    this.queue = [];
  }

  acquire(timeoutMs = this.defaultTimeoutMs) {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return Promise.resolve(() => this._release());
    }
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, timer: null, settled: false };
      entry.timer = setTimeout(() => {
        if (entry.settled) return;
        entry.settled = true;
        const idx = this.queue.indexOf(entry);
        if (idx >= 0) this.queue.splice(idx, 1);
        reject(new WorkframeError(503, "SEMAPHORE_TIMEOUT", "동시 요청 대기 시간이 초과되었습니다.", true));
      }, timeoutMs);
      this.queue.push(entry);
    });
  }

  _release() {
    while (this.queue.length > 0) {
      const next = this.queue.shift();
      if (next.settled) continue;
      next.settled = true;
      clearTimeout(next.timer);
      next.resolve(() => this._release());
      return;
    }
    this.active = Math.max(0, this.active - 1);
  }

  async run(fn, timeoutMs = this.defaultTimeoutMs) {
    const release = await this.acquire(timeoutMs);
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

/**
 * Linearizable SQLite store using Node's built-in node:sqlite.
 * Structural invariants:
 * 1. Short synchronous BEGIN IMMEDIATE transactions (async callbacks inside tx are forbidden and throw).
 * 2. Monotonic global revision counter bumped on every committed mutation.
 * 3. Atomic Idempotency-Key ledger preventing duplicate execution and rejecting payload drift (422).
 */
export class LinearizableSqliteStore {
  constructor({ dbPath = ":memory:", migrationsDir = null, busyTimeoutMs = WORKFRAME_TUNING.SQLITE_BUSY_TIMEOUT_MS, clock = new VirtualClock() } = {}) {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.dbPath = dbPath;
    this.clock = clock;
    this.db = new DatabaseSync(dbPath);
    this._txDepth = 0;
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec(`PRAGMA busy_timeout = ${Math.max(100, Number(busyTimeoutMs))};`);
    if (dbPath !== ":memory:") {
      this.db.exec("PRAGMA journal_mode = WAL;");
    }
    this._initCoreTables();
    if (migrationsDir) {
      this.applyMigrations(migrationsDir);
    }
  }

  _initCoreTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS _wf_migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS _wf_meta (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS _wf_idempotency (
        idem_key TEXT PRIMARY KEY,
        request_hash TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('in_progress','completed')),
        status_code INTEGER NOT NULL,
        response_json TEXT NOT NULL,
        revision INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    const revRow = this.db.prepare("SELECT value_json FROM _wf_meta WHERE key = 'revision'").get();
    if (!revRow) {
      this.db
        .prepare("INSERT INTO _wf_meta (key, value_json, updated_at) VALUES ('revision', '0', ?)")
        .run(this.clock.iso());
    }
  }

  applyMigrations(migrationsDir) {
    const applied = new Set(
      this.db.prepare("SELECT name FROM _wf_migrations").all().map((r) => r.name),
    );
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      this.tx(() => {
        this.db.exec(readFileSync(join(migrationsDir, file), "utf8"));
        this.db
          .prepare("INSERT INTO _wf_migrations (name, applied_at) VALUES (?, ?)")
          .run(file, this.clock.iso());
      });
    }
  }

  tx(fn) {
    if (this._txDepth > 0) {
      const res = fn(this.db);
      if (res && typeof res.then === "function") {
        throw new WorkframeError(500, "ASYNC_IN_TX_FORBIDDEN", "트랜잭션 내부에서는 비동기 I/O를 수행할 수 없습니다.");
      }
      return res;
    }
    this._txDepth += 1;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const res = fn(this.db);
      if (res && typeof res.then === "function") {
        // Prevent holding SQLite write lock across async awaits.
        this.db.exec("ROLLBACK");
        throw new WorkframeError(500, "ASYNC_IN_TX_FORBIDDEN", "트랜잭션 내부에서는 비동기 I/O를 수행할 수 없습니다.");
      }
      this.db.exec("COMMIT");
      return res;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // Already rolled back.
      }
      throw err;
    } finally {
      this._txDepth -= 1;
    }
  }

  getRevision() {
    const row = this.db.prepare("SELECT value_json FROM _wf_meta WHERE key = 'revision'").get();
    return row ? Number(JSON.parse(row.value_json)) : 0;
  }

  bumpRevision() {
    const next = this.getRevision() + 1;
    this.db
      .prepare(
        `INSERT INTO _wf_meta (key, value_json, updated_at) VALUES ('revision', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(JSON.stringify(next), this.clock.iso());
    return next;
  }

  getMeta(key, fallback = null) {
    const row = this.db.prepare("SELECT value_json FROM _wf_meta WHERE key = ?").get(key);
    return row ? JSON.parse(row.value_json) : fallback;
  }

  setMeta(key, value) {
    this.db
      .prepare(
        `INSERT INTO _wf_meta (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(value), this.clock.iso());
  }

  /**
   * Executes a synchronous state mutation atomically with idempotency and linearizable revisioning.
   */
  executeIdempotent({ key, payload, handler }) {
    const nowIso = this.clock.iso();
    if (!key) {
      return this.tx((db) => {
        const revision = this.bumpRevision();
        const result = handler(db, revision);
        return {
          replayed: false,
          statusCode: result?.statusCode ?? 200,
          body: result?.body ?? result,
          revision,
        };
      });
    }

    const requestHash = sha256Hex(payload ?? {});
    return this.tx((db) => {
      const existing = db
        .prepare("SELECT request_hash, status, status_code, response_json, revision FROM _wf_idempotency WHERE idem_key = ?")
        .get(key);
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new WorkframeError(
            422,
            "IDEMPOTENCY_PAYLOAD_MISMATCH",
            "같은 요청 키에 다른 내용이 전달되었습니다.",
          );
        }
        if (existing.status === "in_progress") {
          throw new WorkframeError(409, "IDEMPOTENCY_IN_PROGRESS", "같은 요청이 이미 처리 중입니다.", true);
        }
        return {
          replayed: true,
          statusCode: existing.status_code,
          body: JSON.parse(existing.response_json),
          revision: existing.revision,
        };
      }

      const revision = this.bumpRevision();
      db.prepare(
        `INSERT INTO _wf_idempotency
          (idem_key, request_hash, status, status_code, response_json, revision, created_at, updated_at)
         VALUES (?, ?, 'in_progress', 200, '{}', ?, ?, ?)`,
      ).run(key, requestHash, revision, nowIso, nowIso);

      const result = handler(db, revision);
      const statusCode = result?.statusCode ?? 200;
      const body = result?.body ?? result;
      db.prepare(
        `UPDATE _wf_idempotency
         SET status = 'completed', status_code = ?, response_json = ?, updated_at = ?
         WHERE idem_key = ?`,
      ).run(statusCode, JSON.stringify(body), this.clock.iso(), key);

      return { replayed: false, statusCode, body, revision };
    });
  }

  close() {
    this.db.close();
  }
}
