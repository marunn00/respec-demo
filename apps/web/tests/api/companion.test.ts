import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as proactivePost } from "@/app/api/pets/[id]/proactive/route";
import { POST as chatPost } from "@/app/api/pets/[id]/chat/route";
import { POST as readingPost } from "@/app/api/pets/[id]/life/reading/route";
import { POST as parseSchedulePost } from "@/app/api/schedule/parse-file/route";
import {
  GET as petScheduleGet,
  POST as petSchedulePost,
} from "@/app/api/pets/[id]/schedule/route";
import {
  extractChatPhotoContent,
  getChatUploadsDir,
  parseAndStoreChatPhoto,
} from "@/lib/chatPhoto";

const NICK = "maru";

async function createCompanion(extra: Record<string, unknown> = {}) {
  await enterPost(
    createJsonRequest("http://localhost/api/users/enter", { nickname: NICK, birthYear: 2000 })
  );
  const res = await petsPost(
    createJsonRequest("http://localhost/api/pets", {
      nickname: NICK,
      track: "life",
      category: "companion",
      name: "루미",
      species: "fox",
      companion: { petSpecies: "dog", petName: "보리", favoriteSubject: "수학" },
      ...extra,
    })
  );
  expect(res.status).toBe(201);
  return (await res.json()).pet as { id: number; species: string; track: string; category: string };
}

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

describe("unified companion (life track, category companion)", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("respects the chosen species among all 7 appearances and stores the owner's pet profile", async () => {
    const pet = await createCompanion({ species: "fox" });
    expect(pet.species).toBe("fox");
    expect(pet.track).toBe("life");
    expect(pet.category).toBe("companion");

    const lumiRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: NICK,
        track: "life",
        category: "companion",
        name: "루미2",
        species: "lumi",
        companion: { petSpecies: "cat", petName: "나비" },
      })
    );
    expect(lumiRes.status).toBe(201);
    expect(((await lumiRes.json()).pet as { species: string }).species).toBe("lumi");

    const memories = await prisma.petMemory.findMany({ where: { petId: pet.id } });
    const byKey = Object.fromEntries(memories.map((m) => [m.key, m.content]));
    expect(byKey).toMatchObject({
      companion_pet_species: "dog",
      companion_pet_name: "보리",
      companion_favorite_subject: "수학",
    });
  });

  it("opens with a personalised greeting plus clickable chips and rotates away from a shown script", async () => {
    const pet = await createCompanion();
    const call = async () => {
      const res = await proactivePost(
        createJsonRequest(`http://localhost/api/pets/${pet.id}/proactive`, {
          nickname: NICK,
          period: "night",
          force: true,
        }),
        ctx(pet.id)
      );
      expect(res.status).toBe(200);
      return res.json();
    };

    const first = await call();
    expect(first.source).toBe("ambient");
    expect(first.reply).toContain("보리");
    expect(first.ambient.chips.length).toBeGreaterThanOrEqual(3);

    const second = await call();
    expect(second.ambient.scriptId).not.toBe(first.ambient.scriptId);
    expect(await prisma.ambientShown.count({ where: { petId: pet.id } })).toBe(2);
  });

  it("answers a toxic-food emergency from the rule filter, never from the LLM", async () => {
    const pet = await createCompanion();
    const res = await chatPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/chat`, {
        nickname: NICK,
        message: "저희 말티즈가 초코칩쿠키 반 봉지 먹었는데 괜찮을까요ㅠㅠ",
      }),
      ctx(pet.id)
    );
    const data = await res.json();
    expect(data.source).toBe("safety");
    expect(data.intent).toBe("pet_emergency");
    expect(data.reply).toContain("동물병원");
    expect(data.factBadge).toBeNull();
  });

  it("does not offer saju readings to the companion", async () => {
    const pet = await createCompanion();
    const res = await readingPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/life/reading`, {
        nickname: NICK,
        kind: "saju",
      }),
      ctx(pet.id)
    );
    expect(res.status).toBe(400);
  });

  it("creates a goal-track schedule pet with timetable memories and study ambient greeting", async () => {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", { nickname: NICK, birthYear: 2000 })
    );
    const res = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: NICK,
        track: "goal",
        category: "schedule",
        name: "시간표 루미",
        species: "lumi",
        goalTitle: "평일 학원 사이 30분 복습",
        schedule: {
          timetableSummary: "평일 09~16시 학교, 월수금 18~20시 수학학원",
          focusSubjects: "수학",
        },
      })
    );
    expect(res.status).toBe(201);
    const pet = (await res.json()).pet as { id: number; track: string; category: string; species: string };
    expect(pet.track).toBe("goal");
    expect(pet.category).toBe("schedule");
    expect(pet.species).toBe("lumi");

    const memories = await prisma.petMemory.findMany({ where: { petId: pet.id } });
    const byKey = Object.fromEntries(memories.map((m) => [m.key, m.content]));
    expect(byKey).toMatchObject({
      schedule_timetable: "평일 09~16시 학교, 월수금 18~20시 수학학원",
      schedule_focus_subjects: "수학",
    });

    const greetRes = await proactivePost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/proactive`, {
        nickname: NICK,
        period: "sunset",
        force: true,
      }),
      ctx(pet.id)
    );
    expect(greetRes.status).toBe(200);
    const greet = await greetRes.json();
    expect(greet.source).toBe("ambient");
    expect(greet.ambient.chips.length).toBeGreaterThanOrEqual(2);
  });

  it("answers pet behavior, appetite observation, and academy timetable with domain guidance instead of generic fallback", async () => {
    const { runPetDialogue } = await import("@/lib/llm/agent");
    const pet = await createCompanion();
    const user = await prisma.user.findUniqueOrThrow({ where: { nickname: NICK } });
    const offlineCfg = { skipSpark: true, ollamaUrl: "http://127.0.0.1:1" };

    const potty = await runPetDialogue(user.id, pet.id, "강아지가 배변을 이상한 곳에 봐", {
      llmConfig: offlineCfg,
    });
    expect(potty.reply).toContain("효소 세정제");
    expect(potty.reply).not.toContain("항상 네 편이야");
    expect(potty.factBadge).toBe("궁금증 질문 +10P");
    expect(potty.chips?.some((c) => c.actionType === "propose_training_routine")).toBe(true);

    const appetite = await runPetDialogue(user.id, pet.id, "강아지가 요새 밥을 잘 안먹어", {
      llmConfig: offlineCfg,
    });
    expect(appetite.reply).toContain("동물병원");
    expect(appetite.reply).not.toContain("수학");
    expect(appetite.chips?.every((c) => c.actionType !== "propose_training_routine")).toBe(true);

    const schedRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: NICK,
        track: "goal",
        category: "schedule",
        name: "시간표 코치",
        species: "lumi",
        schedule: {
          timetableSummary: "평일 09~16시 학교, 월수금 18~20시 수학학원",
          focusSubjects: "수학 복습",
        },
      })
    );
    const schedPet = (await schedRes.json()).pet as { id: number };
    const schedReply = await runPetDialogue(
      user.id,
      schedPet.id,
      "월수금 6시 수학학원인데 언제 공부하는 게 좋아?",
      { llmConfig: offlineCfg }
    );
    expect(schedReply.reply).toContain("16:00");
    expect(schedReply.chips?.some((c) => c.actionType === "propose_training_routine")).toBe(true);
  });

  it("parses timetable files (CSV/ICS) and prioritizes newly uploaded file text on re-upload", async () => {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", { nickname: NICK, birthYear: 2000 })
    );

    const parseForm = new FormData();
    parseForm.append("nickname", NICK);
    parseForm.append(
      "file",
      new File(["월수금,18:00~20:00,수학학원\n화목,17:00~19:00,영어학원"], "timetable.csv", {
        type: "text/csv",
      })
    );
    const parseRes = await parseSchedulePost(
      new Request("http://localhost/api/schedule/parse-file", {
        method: "POST",
        body: parseForm,
      })
    );
    expect(parseRes.status).toBe(200);
    const parsed = await parseRes.json();
    expect(parsed.ocrStatus).toBe("parsed");
    expect(parsed.extractedText).toContain("월수금 18:00~20:00 수학학원");

    const schedPetRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: NICK,
        track: "goal",
        category: "schedule",
        name: "일정 냥이",
        species: "cat",
        schedule: {
          timetableSummary: "기존 시간표 텍스트",
          focusSubjects: "수학",
        },
      })
    );
    expect(schedPetRes.status).toBe(201);
    const schedPet = (await schedPetRes.json()).pet as { id: number; species: string };
    expect(schedPet.species).toBe("cat");

    const reuploadForm = new FormData();
    reuploadForm.append("nickname", NICK);
    reuploadForm.append("timetableSummary", "기존 시간표 텍스트");
    reuploadForm.append(
      "file",
      new File(
        [
          "BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:과학학원\nDTSTART:20261201T190000\nDTEND:20261201T210000\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH\nEND:VEVENT\nEND:VCALENDAR",
        ],
        "academy.ics",
        { type: "text/calendar" }
      )
    );
    const saveRes = await petSchedulePost(
      new Request(`http://localhost/api/pets/${schedPet.id}/schedule`, {
        method: "POST",
        body: reuploadForm,
      }),
      ctx(schedPet.id)
    );
    expect(saveRes.status).toBe(200);
    const saved = await saveRes.json();
    expect(saved.schedule.timetableSummary).toContain("화목 19:00~21:00 과학학원");
    expect(saved.schedule.fileName).toBe("academy.ics");

    const getRes = await petScheduleGet(
      new Request(`http://localhost/api/pets/${schedPet.id}/schedule?nickname=${NICK}`),
      ctx(schedPet.id)
    );
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).schedule.timetableSummary).toContain("과학학원");
  });

  it("stores uploaded dog photo in chat and awards care verification points", async () => {
    const { runPetDialogue } = await import("@/lib/llm/agent");
    const pet = await createCompanion({ species: "shiba" });
    const userBefore = await prisma.user.findUniqueOrThrow({ where: { nickname: NICK } });

    // Minimal valid 1x1 PNG bytes
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
      "base64"
    );
    const stored = await parseAndStoreChatPhoto(
      new File([pngBytes], "bori-walk.png", { type: "image/png" })
    );
    const savedDiskPath = path.join(getChatUploadsDir(), path.basename(stored.imagePath));
    expect(fs.existsSync(savedDiskPath)).toBe(true);

    try {
      const result = await runPetDialogue(userBefore.id, pet.id, "보리 산책 다녀왔어!", {
        llmConfig: { skipSpark: true, ollamaUrl: "http://127.0.0.1:1" },
        photo: {
          imagePath: stored.imagePath,
          caption: "강아지가 공원 산책로를 걷고 있는 모습",
          verifyCare: true,
        },
      });
      expect(result.factBadge).toContain("사진 인증");
      expect(result.factBadge).toContain("+15P");

      const userAfter = await prisma.user.findUniqueOrThrow({ where: { id: userBefore.id } });
      expect(userAfter.points).toBeGreaterThanOrEqual(userBefore.points + 15);

      const savedMsg = await prisma.chatMessage.findFirst({
        where: { petId: pet.id, role: "user" },
        orderBy: { id: "desc" },
      });
      const parsedContent = extractChatPhotoContent(savedMsg?.content ?? "");
      expect(parsedContent.imagePath).toBe(stored.imagePath);
      expect(parsedContent.text).toContain("보리 산책 다녀왔어!");
    } finally {
      if (fs.existsSync(savedDiskPath)) {
        fs.unlinkSync(savedDiskPath);
      }
    }
  });
});
