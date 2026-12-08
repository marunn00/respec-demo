import type { Observation } from "../life/agent/observe";
import type { Trigger } from "../life/rules";
import { activeStages, MAX_REMINDERS_PER_TASK_PER_DAY, remindersToday, STAGE_RULE } from "./schedule";

const LABEL = {
  deadline_d3: "마감 사흘 전 아침, 시작 시각이 아직 없음",
  deadline_start: "정해 둔 시작 시각이 됨",
  deadline_start_late: "시작하기로 한 시각에서 조금 지났음",
  deadline_eve: "마감 하루 전 저녁",
  deadline_overdue: "마감이 지났음",
} as const;

/** Deadline triggers for the observation; the caller still applies fired/muted filtering. */
export function deadlineTriggers(obs: Observation): Trigger[] {
  const out: Trigger[] = [];
  const at = new Date(obs.at);
  for (const f of obs.deadlines ?? []) {
    if (remindersToday(obs.fired, f.taskId, obs.date) >= MAX_REMINDERS_PER_TASK_PER_DAY) continue;
    for (const s of activeStages(f, at)) {
      const rule = STAGE_RULE[s.stage];
      out.push({ id: `rule:${rule}:${f.taskId}`, kind: "rule", rule, dedupeKey: s.key, label: LABEL[rule], suggested: "send_message", detail: f.title, taskId: f.taskId });
    }
  }
  const brief = obs.brief;
  if (brief && !brief.sentToday && !obs.quiet && brief.dueCount + brief.meetingCount > 0) {
    out.push({ id: "rule:deadline_brief", kind: "rule", rule: "deadline_brief", dedupeKey: `deadline_brief:${obs.date}`, label: "방해 금지가 끝난 뒤 첫 평가, 오늘·내일 챙길 일정이 있음", suggested: "send_message" });
  }
  return out;
}
