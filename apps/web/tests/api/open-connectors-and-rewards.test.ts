import { describe, it, expect, beforeEach } from "vitest";
import { PDFDocument } from "pdf-lib";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as chatPost } from "@/app/api/pets/[id]/chat/route";
import { POST as studySessionPost } from "@/app/api/pets/[id]/study-session/route";
import {
  GET as studyProfileGet,
  POST as studyProfilePost,
} from "@/app/api/pets/[id]/study-profile/route";
import { POST as verifyPdfPost } from "@/app/api/pets/[id]/verify-pdf/route";
import { GET as connectorsGet } from "@/app/api/pets/[id]/connectors/route";
import { GET as calendarIcsGet } from "@/app/api/pets/[id]/calendar.ics/route";

const NICK = "maru_ext";
const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function setupUserAndPet(category: "companion" | "schedule") {
  await enterPost(
    createJsonRequest("http://localhost/api/users/enter", {
      nickname: NICK,
      birthYear: 2002,
    })
  );
  const body =
    category === "companion"
      ? {
          nickname: NICK,
          track: "life",
          category: "companion",
          name: "루미",
          species: "lumi",
          companion: { petSpecies: "dog", petName: "보리", favoriteSubject: "수학" },
        }
      : {
          nickname: NICK,
          track: "goal",
          category: "schedule",
          name: "일정루미",
          species: "lumi",
          goalTitle: "기말고사 30분 집중 루틴",
          schedule: {
            timetableSummary: "평일 09~16시 학교, 월수금 18~20시 수학학원",
            focusSubjects: "수학",
          },
        };
  const res = await petsPost(createJsonRequest("http://localhost/api/pets", body));
  expect(res.status).toBe(201);
  return (await res.json()).pet as { id: number };
}

describe("pet care rewards, behavior follow-up questions, and vet summary", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("rewards health observation (+10P/+20XP), behavior Q&A (+10P with 2-step chips), diary bonus (+22P), and suppresses reward on emergency", async () => {
    const pet = await setupUserAndPet("companion");

    // 1. Health question -> +10P / +20XP, never proposes routine
    const healthRes = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/chat`, {
        nickname: NICK,
        message: "보리가 오늘 아침부터 밥을 안 먹고 기운이 좀 없어 보여요",
      }),
      ctx(pet.id)
    );
    const healthData = await healthRes.json();
    expect(healthRes.status).toBe(200);
    expect(healthData.factBadge).toContain("+10P/+20XP");
    expect(
      (healthData.chips ?? []).some(
        (c: { actionType: string }) => c.actionType === "propose_training_routine"
      )
    ).toBe(false);

    // 2. Expanded training card (resource-guarding) -> 2-step behavior follow-up chips + routine proposal + +10P
    const behaviorRes = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/chat`, {
        nickname: NICK,
        message: "보리가 밥그릇 근처에 가면 으르렁거리는데 어떻게 해야 하나요?",
      }),
      ctx(pet.id)
    );
    const behaviorData = await behaviorRes.json();
    expect(behaviorRes.status).toBe(200);
    expect(behaviorData.factBadge).toContain("+10P");
    expect(
      behaviorData.chips.some(
        (c: { actionType: string }) => c.actionType === "propose_training_routine"
      )
    ).toBe(true);
    expect(
      behaviorData.chips.filter((c: { intentId: string }) =>
        c.intentId.startsWith("behavior_q_resource-guarding")
      ).length
    ).toBe(2);

    // 3. Diary with >= 20 chars -> +22P bonus
    const diaryRes = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/chat`, {
        nickname: NICK,
        message: "오늘 저녁에 공원 한 바퀴 산책했고 밥도 아주 맛있게 다 먹었어 일기 기록해 줘",
      }),
      ctx(pet.id)
    );
    const diaryData = await diaryRes.json();
    expect(diaryData.factBadge).toContain("+22P");

    const userBeforeEmergency = await prisma.user.findUniqueOrThrow({
      where: { nickname: NICK },
    });
    expect(userBeforeEmergency.points).toBe(42);

    // 4. Emergency -> 0 reward + OSM vet search URL
    const emergencyRes = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/chat`, {
        nickname: NICK,
        message: "보리가 방금 초콜릿 한 조각을 먹었어요",
      }),
      ctx(pet.id)
    );
    const emergencyData = await emergencyRes.json();
    expect(emergencyData.intent).toBe("pet_emergency");
    expect(emergencyData.reply).toContain("openstreetmap.org");
    expect(emergencyData.factBadge).toBeNull();

    const userAfterEmergency = await prisma.user.findUniqueOrThrow({
      where: { nickname: NICK },
    });
    expect(userAfterEmergency.points).toBe(42);

    // 5. Connectors API returns walkSafety + vetSummary aggregating health + emergency observations
    const connRes = await connectorsGet(
      new Request(
        `http://localhost/api/pets/${pet.id}/connectors?nickname=${NICK}&offline=1`
      ),
      ctx(pet.id)
    );
    const connData = await connRes.json();
    expect(connRes.status).toBe(200);
    expect(connData.petCare.walkSafety.level).toBe("safe");
    expect(connData.petCare.vetSummary.totalEntries).toBeGreaterThanOrEqual(2);
    expect(connData.petCare.vetSummary.hasEmergencyFlag).toBe(true);

    // 6. Calendar ICS export contains preventive heartworm RRULE
    const icsRes = await calendarIcsGet(
      new Request(`http://localhost/api/pets/${pet.id}/calendar.ics?nickname=${NICK}`),
      ctx(pet.id)
    );
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get("content-type")).toContain("text/calendar");
    const icsText = await icsRes.text();
    expect(icsText).toContain("BEGIN:VCALENDAR");
    expect(icsText).toContain("RRULE:FREQ=MONTHLY");
  });
});

describe("study schedule rewards, profiler, mode switching, and local PDF diff", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("profiles study type, activates exam-prep mode, rewards progressive + bridge sessions, and verifies PDF diff", async () => {
    const pet = await setupUserAndPet("schedule");

    // 1. Onboarding quiz + upcoming exam date (5 days from now)
    const examDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const profRes = await studyProfilePost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/study-profile`, {
        nickname: NICK,
        answers: ["a", "a", "a", "b"],
        examDates: [examDate],
      }),
      ctx(pet.id)
    );
    const profData = await profRes.json();
    expect(profRes.status).toBe(200);
    expect(profData.studyType).toBe("cram");
    expect(profData.studyTypeMeta.label).toBe("벼락치기형");
    expect(["exam-prep", "recovery"]).toContain(profData.mode);

    const profGetRes = await studyProfileGet(
      new Request(`http://localhost/api/pets/${pet.id}/study-profile?nickname=${NICK}`),
      ctx(pet.id)
    );
    expect((await profGetRes.json()).questions).toHaveLength(4);

    // 2. Warmup 15m -> 10 base + 5 start = 15P
    const warmupRes = await studySessionPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/study-session`, {
        nickname: NICK,
        blockId: "blk-warmup",
        durationMin: 15,
        warmup: true,
      }),
      ctx(pet.id)
    );
    const warmupData = await warmupRes.json();
    expect(warmupData.granted).toBe(true);
    expect(warmupData.rewardPoints).toBe(15);

    // Duplicate blockId rejected cleanly
    const dupRes = await studySessionPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/study-session`, {
        nickname: NICK,
        blockId: "blk-warmup",
        durationMin: 15,
        warmup: true,
      }),
      ctx(pet.id)
    );
    expect((await dupRes.json()).granted).toBe(false);

    // 3. Favorite subject 30m with proof after warmup -> (18+5)*1.5 + 15 bridge = 50P
    const favRes = await studySessionPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/study-session`, {
        nickname: NICK,
        blockId: "blk-math",
        durationMin: 30,
        proof: true,
        favoriteSubject: true,
      }),
      ctx(pet.id)
    );
    const favData = await favRes.json();
    expect(favData.granted).toBe(true);
    expect(favData.rewardPoints).toBe(50);

    // 4. Local PDF hash diff verification (first baseline -> second modified page)
    const makePdf = async (extraPage: boolean) => {
      const doc = await PDFDocument.create();
      doc.addPage([200, 200]);
      if (extraPage) doc.addPage([200, 200]);
      return doc.save();
    };

    const form1 = new FormData();
    form1.set("nickname", NICK);
    form1.set("file", new File([Buffer.from(await makePdf(false))], "notes.pdf", { type: "application/pdf" }));
    const pdf1 = await (
      await verifyPdfPost(
        new Request(`http://localhost/api/pets/${pet.id}/verify-pdf`, {
          method: "POST",
          body: form1,
        }),
        ctx(pet.id)
      )
    ).json();
    expect(pdf1.baselineCreated).toBe(true);
    expect(pdf1.verified).toBe(false);

    const form2 = new FormData();
    form2.set("nickname", NICK);
    form2.set("file", new File([Buffer.from(await makePdf(true))], "notes.pdf", { type: "application/pdf" }));
    const pdf2 = await (
      await verifyPdfPost(
        new Request(`http://localhost/api/pets/${pet.id}/verify-pdf`, {
          method: "POST",
          body: form2,
        }),
        ctx(pet.id)
      )
    ).json();
    expect(pdf2.baselineCreated).toBe(false);
    expect(pdf2.verified).toBe(true);
    expect(pdf2.changedPages).toContain(2);
  });
});
