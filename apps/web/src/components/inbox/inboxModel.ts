import type { InboxThreadDto } from "@/lib/contracts";
import type { ChatMessageSummary } from "@/lib/llm/agent";
import type { PetSummary } from "@/lib/pets";

/** Most recent conversation first (Instagram DM order); threads with no messages go last, by name. */
export function sortThreads(threads: InboxThreadDto[]): InboxThreadDto[] {
  return [...threads].sort((a, b) => {
    const ta = a.lastMessage?.createdAt ?? "";
    const tb = b.lastMessage?.createdAt ?? "";
    if (ta && tb) return tb.localeCompare(ta);
    if (ta) return -1;
    if (tb) return 1;
    return a.petName.localeCompare(b.petName, "ko");
  });
}

export function unreadTotal(threads: InboxThreadDto[]): number {
  return threads.reduce((sum, t) => sum + Math.max(0, t.unread || 0), 0);
}

/** "9+" style label for tab badges. */
export function badgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/**
 * Builds threads on the client from chat history when /api/inbox is not available.
 * `lastReadId[petId]` is the last message id the user has seen in that thread.
 */
export function buildFallbackThreads(
  pets: PetSummary[],
  messagesByPet: Record<number, ChatMessageSummary[]>,
  lastReadId: Record<number, number>
): InboxThreadDto[] {
  return pets.map((pet) => {
    const msgs = messagesByPet[pet.id] ?? [];
    const last = msgs[msgs.length - 1] ?? null;
    const readUpTo = lastReadId[pet.id] ?? 0;
    const unread = msgs.filter((m) => m.role !== "user" && m.id > readUpTo).length;
    return {
      petId: pet.id,
      petName: pet.name,
      species: pet.species,
      formStage: pet.formStage,
      category: pet.category,
      lastMessage: last
        ? { id: last.id, content: last.content, isProactive: last.isProactive, createdAt: last.createdAt }
        : null,
      unread,
    };
  });
}

/** Relative time in Korean, like DM lists: 방금, 5분, 3시간, 어제, 12월 3일. */
export function relativeTimeKo(iso: string, now: Date): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  if (t > now.getTime() + 60_000) {
    // dev clock moved back: a "future" message shows its clock time instead of 방금 (QA P2-10)
    const k = new Date(t + 9 * 3600_000);
    const h = k.getUTCHours();
    return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
  }
  const diff = Math.max(0, now.getTime() - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "방금";
  if (min < 60) return `${min}분`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}시간`;
  const d = new Date(t + 9 * 3600_000);
  const n = new Date(now.getTime() + 9 * 3600_000);
  const dayDiff = Math.round(
    (Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) -
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) /
      86_400_000
  );
  if (dayDiff === 1) return "어제";
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
