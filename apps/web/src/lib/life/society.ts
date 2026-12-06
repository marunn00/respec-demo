/** Same-owner, deterministic favours. No inference jobs, private gossip or owner contacts. */
import type { PetSocialPlan, Prisma } from "@prisma/client";
import { prisma, runSqliteTx } from "../db";
import type { PetActivityDto, PetActivityKind } from "../contracts";
import { kstDateKey, kstTime } from "./clock";
import { refreshCommitments } from "./commitments";
import { withP } from "./activity/diary";

export interface SocietyPeer { id: number; userId: number; name: string; available: boolean; energy: number }
type SocietyIntent = "invite" | "accept" | "decline" | "favour_done" | "thanks" | "cancel";
const LINES = {
  meal: ["점심 준비 같이 할래?", "내가 상 차릴게."],
  water: ["물 마실 자리 만들까?", "컵은 내가 챙길게."],
  task: ["시작할 자리 같이 꾸밀까?", "내가 옆에서 도울게."],
  thanks: ["함께해 줘서 고마워.", "다음에도 같이 하자."],
} as const;

async function record(tx: Prisma.TransactionClient, plan: PetSocialPlan, intent: SocietyIntent, at: Date, reason: string) {
  const actor = ["accept", "decline", "favour_done"].includes(intent) ? plan.helperId : plan.requesterId;
  await tx.agentEvent.upsert({ where: { dedupeKey: `society:${plan.id}:${intent}` }, update: {}, create: {
    userId: plan.userId, petId: actor, kind: "society", intent, result: intent, at, createdAt: at, dedupeKey: `society:${plan.id}:${intent}`, reason, source: "rules", commitmentId: plan.commitmentId,
    payloadJson: JSON.stringify({ sharedPlanId: plan.id, requesterId: plan.requesterId, helperId: plan.helperId }),
    evidenceJson: JSON.stringify([{ kind: "commitment", label: reason, observedAt: at.toISOString() }]),
  } });
}

/** Invite once per commitment/day; a busy friend's decline is respected until tomorrow. */
export async function coordinateSociety(peers: SocietyPeer[], at: Date): Promise<PetSocialPlan[]> {
  if (peers.length < 2 || kstTime(at).hour < 8 || kstTime(at).hour >= 21) return [];
  const userId = peers[0].userId;
  peers = peers.filter(p => p.userId === userId);
  for (const peer of peers) await refreshCommitments(peer.id, at);
  await settleSociety(userId, at);
  const commitments = await prisma.petCommitment.findMany({ where: { userId, petId: { in: peers.map(p => p.id) }, status: { in: ["accepted", "waiting"] }, windowStart: { lte: at }, windowEnd: { gt: at } }, orderBy: { id: "asc" } });
  const busy = new Set<number>();
  const plans: PetSocialPlan[] = [];
  const gratitude = await prisma.petSocialPlan.findMany({ where: { userId, status: "thanked", thanksStartedAt: null, thanksAt: { lte: at } }, orderBy: { id: "asc" } });
  for (const plan of gratitude) {
    const pair = peers.filter(p => p.id === plan.requesterId || p.id === plan.helperId);
    if (pair.length !== 2 || pair.some(p => !p.available || p.energy < 30 || busy.has(p.id))) continue;
    const marked = await prisma.petSocialPlan.updateMany({ where: { id: plan.id, thanksStartedAt: null }, data: { thanksStartedAt: at } });
    if (!marked.count) continue;
    plans.push({ ...plan, kind: "chat_friend", startedAt: at, endsAt: new Date(at.getTime() + 3 * 60_000), thanksStartedAt: at });
    pair.forEach(p => busy.add(p.id));
  }
  for (const c of commitments) {
    // nextCheckAt throttles owner reminders, not the pets' own preparation.
    const requester = peers.find(p => p.id === c.petId);
    if (!requester || busy.has(requester.id)) continue;
    const helper = peers.find(p => p.id !== requester.id && !busy.has(p.id) && p.available && p.energy >= 30) ?? peers.find(p => p.id !== requester.id && !busy.has(p.id));
    if (!helper) continue;
    const key = `favour:${c.id}:${kstDateKey(at)}`;
    const plan = await runSqliteTx(async tx => {
      if (await tx.petSocialPlan.findUnique({ where: { key } })) return null;
      if (await tx.petSocialPlan.findFirst({ where: { commitmentId: c.id, OR: [{ status: { in: ["accepted", "favoured"] } }, { status: "thanked", thanksStartedAt: null }] } })) return null;
      const pets = await tx.pet.count({ where: { id: { in: [requester.id, helper.id] }, userId } });
      const current = await tx.petCommitment.findFirst({ where: { id: c.id, userId, petId: requester.id, status: { in: ["accepted", "waiting"] } } });
      if (pets !== 2 || !current) return null;
      const accepted = requester.available && helper.available && requester.energy >= 30 && helper.energy >= 30;
      const row = await tx.petSocialPlan.create({ data: { userId, requesterId: requester.id, helperId: helper.id, commitmentId: c.id, date: kstDateKey(at), key, kind: c.kind === "task" ? "chat_friend" : "visit_friend", status: accepted ? "accepted" : "declined", baselineProgress: c.progress, startedAt: at, endsAt: new Date(at.getTime() + 5 * 60_000) } });
      await record(tx, row, "invite", at, "수락한 약속의 준비를 같이 하자고 부탁했어");
      await record(tx, row, accepted ? "accept" : "decline", at, accepted ? "함께 준비하기로 했어" : "지금은 쉬고 싶어. 다음에 같이 하자");
      return accepted ? row : null;
    });
    if (plan) { plans.push(plan); busy.add(requester.id); busy.add(helper.id); }
  }
  return plans;
}

/** Favour proof = both finished activities; thanks proof = a newer real owner record. */
export async function settleSociety(userId: number, at: Date): Promise<void> {
  const pending = await prisma.petSocialPlan.findMany({ where: { userId, status: { in: ["accepted", "favoured"] }, startedAt: { lte: at } } });
  for (const plan of pending) {
    await refreshCommitments(plan.requesterId, at);
    await runSqliteTx(async tx => {
      const p = await tx.petSocialPlan.findUniqueOrThrow({ where: { id: plan.id } });
      if (!["accepted", "favoured"].includes(p.status)) return;
      const c = await tx.petCommitment.findUnique({ where: { id: p.commitmentId } });
      const friends = await tx.pet.findMany({ where: { id: { in: [p.requesterId, p.helperId] }, userId }, select: { id: true, name: true } });
      if (!c || friends.length !== 2 || ["cancelled", "expired", "snoozed"].includes(c.status)) {
        await tx.petSocialPlan.update({ where: { id: p.id }, data: { status: "cancelled" } });
        await record(tx, p, "cancel", at, "약속이 바뀌어서 함께할 준비도 멈췄어");
        return;
      }
      if (p.status === "accepted" && at >= p.endsAt) {
        const completed = await tx.petDiaryEntry.count({ where: { petId: { in: [p.requesterId, p.helperId] }, kind: p.kind, at: p.startedAt } });
        if (completed < 2) {
          // Interrupted activities cannot later turn into an invented favour.
          if (at.getTime() - p.endsAt.getTime() > 30 * 60_000) {
            await tx.petSocialPlan.update({ where: { id: p.id }, data: { status: "cancelled" } });
            await record(tx, p, "cancel", at, "준비하던 일은 다음에 이어 하기로 했어");
          }
          return;
        }
        await tx.petSocialPlan.update({ where: { id: p.id }, data: { status: "favoured", favourAt: p.endsAt } });
        await record(tx, p, "favour_done", p.endsAt, "둘의 실제 활동 기록으로 함께한 준비를 확인했어");
        p.status = "favoured";
      }
      if (p.status === "favoured" && c.progress > p.baselineProgress) {
        await tx.petSocialPlan.update({ where: { id: p.id }, data: { status: "thanked", thanksAt: at } });
        await record(tx, p, "thanks", at, "주인의 실제 기록이 남아 함께한 친구에게 고마움을 전했어");
        for (const friend of friends) {
          const other = friends.find(f => f.id !== friend.id)!;
          const text = `${withP(other.name)} 준비한 ${c.title}, 실제 기록이 남아서 서로 고맙다고 했어`;
          const old = await tx.petDiaryEntry.findUnique({ where: { petId_kind_at: { petId: friend.id, kind: "user_event", at } } });
          await tx.petDiaryEntry.upsert({ where: { petId_kind_at: { petId: friend.id, kind: "user_event", at } }, create: { petId: friend.id, kind: "user_event", at, text }, update: { text: old ? `${old.text}\n${text}` : text } });
        }
      }
    });
  }
}

export async function socialActivityFields(petId: number, partnerId: number, startedAt: Date): Promise<Pick<PetActivityDto, "sharedPlanId" | "role" | "dialogueLine">> {
  const plan = await prisma.petSocialPlan.findFirst({ where: { AND: [{ OR: [{ startedAt }, { thanksStartedAt: startedAt }] }, { OR: [{ requesterId: petId, helperId: partnerId }, { requesterId: partnerId, helperId: petId }] }] }, orderBy: { id: "desc" } });
  if (!plan || ["declined", "cancelled"].includes(plan.status)) return { sharedPlanId: null, role: "friend", dialogueLine: petId < partnerId ? "오늘 같이 걸을래?" : "좋아, 같이 가자." };
  const c = await prisma.petCommitment.findUnique({ where: { id: plan.commitmentId } });
  const role = petId === plan.requesterId ? "requester" : "helper";
  const lines = plan.status === "thanked" ? LINES.thanks : c?.kind === "meal" ? LINES.meal : c?.kind === "water" ? LINES.water : LINES.task;
  return { sharedPlanId: plan.id, role, dialogueLine: lines[role === "requester" ? 0 : 1] };
}

export function socialKind(plan: PetSocialPlan): PetActivityKind { return plan.kind === "chat_friend" ? "chat_friend" : "visit_friend"; }
