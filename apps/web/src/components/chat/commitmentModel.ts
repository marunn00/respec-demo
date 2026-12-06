import type {
  AgendaStatus,
  AutonomyLevel,
  CommitmentStatus,
  DecisionReceiptDto,
  PetMemoryDto,
} from "@/lib/contracts";
import { agendaTime } from "@/components/home/homeModel";

export type StatusTone = "brand" | "accent" | "neutral" | "warn" | "muted";

export const COMMITMENT_STATUS_META: Record<
  CommitmentStatus,
  { label: string; tone: StatusTone; honestDone: boolean }
> = {
  proposed: { label: "새 약속 제안", tone: "accent", honestDone: false },
  accepted: { label: "약속함", tone: "brand", honestDone: false },
  running: { label: "진행 중", tone: "brand", honestDone: false },
  waiting: { label: "기다리는 중", tone: "accent", honestDone: false },
  succeeded: { label: "지켰어요", tone: "brand", honestDone: true },
  skipped: { label: "건너뜀", tone: "muted", honestDone: false },
  expired: { label: "시간 지남", tone: "warn", honestDone: false },
  failed: { label: "못 지킴", tone: "warn", honestDone: false },
  cancelled: { label: "취소됨", tone: "muted", honestDone: false },
};

export const AGENDA_STATUS_META: Record<
  AgendaStatus,
  { label: string; tone: StatusTone; honestDone: boolean }
> = {
  done: { label: "완료", tone: "brand", honestDone: true },
  waiting: { label: "기다리는 중", tone: "accent", honestDone: false },
  planned: { label: "예정", tone: "neutral", honestDone: false },
  missed: { label: "지나감", tone: "warn", honestDone: false },
  skipped: { label: "건너뜀", tone: "muted", honestDone: false },
};

const VALID_AGENDA_STATUS = new Set<AgendaStatus>(["planned", "waiting", "done", "missed", "skipped"]);

/**
 * Resolves honest agenda status: explicit `status` always wins; passing time never
 * promotes an undone item to `"done"`. Items >90 min past without completion resolve to `"missed"`.
 */
export function resolveAgendaStatus(
  item: { at: string; done: boolean; status?: AgendaStatus },
  now: Date
): AgendaStatus {
  if (item.status && VALID_AGENDA_STATUS.has(item.status)) {
    return item.status;
  }
  if (item.done) return "done";
  const scheduled = agendaTime(item.at, now);
  const elapsedMs = now.getTime() - scheduled;
  if (elapsedMs > 90 * 60_000) return "missed";
  if (elapsedMs >= -60_000) return "waiting";
  return "planned";
}

export const RESULT_STATUS_LABEL: Record<DecisionReceiptDto["result"], string> = {
  sent: "메시지 보냄",
  inbox_only: "소식함에만 남김",
  deferred: "잠시 미룸",
  coalesced: "다른 소식과 묶어 보냄",
  dropped: "조용히 넘김",
  waited: "더 기다림",
};

export const AUTONOMY_OPTIONS: { value: AutonomyLevel; label: string; desc: string }[] = [
  { value: "quiet", label: "조용히", desc: "꼭 필요한 소식만 먼저 보내요" },
  { value: "balanced", label: "보통", desc: "하루 흐름에 맞춰 알맞게 챙겨요" },
  { value: "proactive", label: "적극적으로", desc: "먼저 안부와 제안을 자주 건네요" },
];

export const MEMORY_KIND_LABEL: Record<PetMemoryDto["kind"], string> = {
  fact: "알고 있는 사실",
  preference: "취향",
  reflection: "돌아보기",
  hypothesis: "느낀 점",
};
