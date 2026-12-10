/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/api/src/service.ts,
 * "미니 선생님 모드" section).
 *
 * 마일스톤을 마치면 그 마일스톤의 마지막 단원으로 질문 1개. 펫이 학생, 내가 선생님.
 * 모델이 없으면 판정은 항상 "확인 필요". "이의 있어요"를 누르면 "확인 필요"로 바뀌고 점수에서 빠진다.
 * 일부 맞음·틀림이면 "다시 볼 곳"으로 기록하고, 다음에 펫이 먼저 꺼낸다.
 */
import { prisma, runSqliteTx } from "../db";
import { now as clockNow } from "../life/clock";
import type { LlmCallConfig } from "../llm/client";
import { ApiError } from "../users";
import { TeacherAnswerReq, runStudyTask, teacherJudgeTask, teacherQuestionTask } from "./ai";
import { teacherScore, type TeacherVerdict } from "./rules";
import { loadStudyPet, shameFree } from "./service";

function concepts(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

async function requireStudy(userId: number, petId: number) {
  const pet = await loadStudyPet(userId, petId);
  if (!pet.studyProfile) throw new ApiError(404, "study_setup_required");
  return { pet, profile: pet.studyProfile };
}

export async function teacherStart(userId: number, petId: number, sessionId: number, config?: LlmCallConfig) {
  const { profile } = await requireStudy(userId, petId);
  const s = await prisma.studyTeacherSession.findFirst({ where: { id: sessionId, petId } });
  if (!s) throw new ApiError(404, "study_teacher_not_found");
  if (s.status === "asked" && s.question) {
    const unit = s.unitId ? await prisma.studyUnit.findUnique({ where: { id: s.unitId }, select: { title: true } }) : null;
    return { question: s.question, unitTitle: unit?.title ?? null, source: "cached" as const };
  }
  if (s.status === "answered") throw new ApiError(409, "study_teacher_done");
  const unit = await prisma.studyUnit.findFirst({
    where: { petId, milestone: s.milestone, skipped: false },
    orderBy: { position: "desc" },
  });
  if (!unit) throw new ApiError(404, "study_unit_not_found");
  const q = await runStudyTask(teacherQuestionTask(profile.subject, unit.title, concepts(unit.conceptsJson)), config);
  const question = shameFree(q.data.question, `선생님, ${concepts(unit.conceptsJson)[0] ?? unit.title}이(가) 뭐예요? 예를 하나 들어 주세요.`);
  await prisma.studyTeacherSession.update({ where: { id: s.id }, data: { status: "asked", question, unitId: unit.id } });
  return { question, unitTitle: unit.title, source: q.source };
}

export async function teacherAnswer(userId: number, petId: number, sessionId: number, raw: unknown, config?: LlmCallConfig) {
  const { profile } = await requireStudy(userId, petId);
  const parsed = TeacherAnswerReq.safeParse(raw);
  if (!parsed.success) throw new ApiError(400, "invalid_study_input");
  const answer = parsed.data.text;
  const s = await prisma.studyTeacherSession.findFirst({ where: { id: sessionId, petId } });
  if (!s) throw new ApiError(404, "study_teacher_not_found");
  if (s.status !== "asked" || !s.question || !s.unitId) throw new ApiError(409, "study_teacher_not_asked");
  const unit = await prisma.studyUnit.findUniqueOrThrow({ where: { id: s.unitId } });
  const list = concepts(unit.conceptsJson);
  const j = await runStudyTask(
    teacherJudgeTask({ subject: profile.subject, unitTitle: unit.title, concepts: list, question: s.question, answer }),
    config
  );
  await runSqliteTx(async (tx) => {
    const claimed = await tx.studyTeacherSession.updateMany({
      where: { id: s.id, status: "asked" },
      data: { status: "answered", answer, verdict: j.data.verdict, judgeSource: j.source },
    });
    if (claimed.count === 0) throw new ApiError(409, "study_teacher_done");
    if (j.data.verdict === "wrong" || j.data.verdict === "partial") {
      await tx.studyReviewPoint.create({
        data: { petId, unitId: unit.id, concept: j.data.missing || list[0] || unit.title, source: "teacher", createdAt: clockNow() },
      });
    }
  });
  return {
    ...j.data,
    reply: shameFree(j.data.reply, "설명 고마워요! 같이 한 번 더 볼게요."),
    unitTitle: unit.title,
    source: j.source,
    score: await teacherScoreFor(petId),
  };
}

export async function teacherObjection(userId: number, petId: number, sessionId: number) {
  await requireStudy(userId, petId);
  const r = await prisma.studyTeacherSession.updateMany({
    where: { id: sessionId, petId, status: "answered" },
    data: { verdict: "unsure", objection: true },
  });
  if (r.count === 0) throw new ApiError(404, "study_teacher_not_answered");
  return { verdict: "unsure" as const, score: await teacherScoreFor(petId) };
}

/** 확인 필요는 점수에서 빼고 70% 이상이면 통과 (the full 선생님 모드 / graduation is deferred). */
export async function teacherScoreFor(petId: number) {
  const rows = await prisma.studyTeacherSession.findMany({ where: { petId, status: "answered" }, select: { verdict: true } });
  return teacherScore(rows.map((r) => (r.verdict ?? "unsure") as TeacherVerdict));
}
