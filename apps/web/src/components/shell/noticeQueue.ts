/** Pure FIFO queue for stacked foreground NoticeBanner items (deduplicated). */

export interface NoticeQueue<T> {
  active: T | null;
  queued: T[];
}

export function createNoticeQueue<T>(): NoticeQueue<T> {
  return { active: null, queued: [] };
}

function noticeFingerprint(item: unknown): string {
  if (!item || typeof item !== "object") return String(item);
  const r = item as Record<string, unknown>;
  if (r.id !== undefined && r.id !== null) return `id:${String(r.id)}`;
  return `k:${String(r.kind ?? "")}|${String(r.title ?? r.petName ?? "")}|${String(r.text ?? r.body ?? "")}`;
}

export function enqueueNotice<T>(queue: NoticeQueue<T>, item: T): NoticeQueue<T> {
  const fp = noticeFingerprint(item);
  if (queue.active && noticeFingerprint(queue.active) === fp) return queue;
  if (queue.queued.some((q) => noticeFingerprint(q) === fp)) return queue;
  if (!queue.active) {
    return { active: item, queued: queue.queued };
  }
  return { active: queue.active, queued: [...queue.queued, item] };
}

export function dismissActiveNotice<T>(queue: NoticeQueue<T>): NoticeQueue<T> {
  if (queue.queued.length === 0) {
    return { active: null, queued: [] };
  }
  const [next, ...rest] = queue.queued;
  return { active: next, queued: rest };
}
