import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma, resetDb } from "../helpers/db";
import { candidates, intentBoost, selectActivity, type SelectorInput } from "@/lib/life/activity/selector";
import { activityDiaryText } from "@/lib/life/activity/diary";
import { decorateRoom, freeTiles, RESERVED_TILES } from "@/lib/life/activity/decorate";
import { runActivityTick, getActivityView, listDiary } from "@/lib/life/activity/engine";
import { getLifeStateDto } from "@/lib/life/engine";
import { GET as diaryGet } from "@/app/api/pets/[id]/diary/route";
import type { PetActivityKind } from "@/lib/contracts";

const at = (hhmm: string, date = "2026-12-05") => new Date(`${date}T${hhmm}:00+09:00`);

function input(over: Partial<SelectorInput> = {}): SelectorInput {
  return {
    petId: 1,
    category: "meal",
    at: at("12:30"),
    needs: { hunger: 70, energy: 80, fun: 70, social: 70 },
    recentKinds: [],
    agendaIntents: [],
    friendAvailable: false,
    canDecorate: true,
    ...over,
  };
}

describe("selector", () => {
  it("picks eat when hunger is low in a meal window (meal and saju pets)", () => {
    for (const category of ["meal", "saju"]) {
      for (const hhmm of ["12:10", "12:40", "13:20", "18:30"]) {
        const s = selectActivity(input({ category, at: at(hhmm), needs: { hunger: 12, energy: 80, fun: 70, social: 70 } }));
        expect(s.kind).toBe("eat");
        expect(s.spot).toBe("room:table");
      }
    }
  });

  it("sleeps at night in room:bed until 07:00 KST", () => {
    for (const hhmm of ["23:10", "02:00", "06:30"]) {
      const s = selectActivity(input({ at: at(hhmm), recentKinds: ["sleep"] }));
      expect(s.kind).toBe("sleep");
      expect(s.spot).toBe("room:bed");
    }
    const s = selectActivity(input({ at: at("23:00") }));
    expect(new Date(at("23:00").getTime() + s.durationMs).toISOString()).toBe(at("07:00", "2026-12-06").toISOString());
  });

  it("never repeats the previous activity when there is another option", () => {
    const kinds: PetActivityKind[] = ["garden", "read", "fish", "stroll", "cook"];
    for (const last of kinds) {
      for (let m = 0; m < 40; m++) {
        const when = new Date(at("10:00").getTime() + m * 7 * 60_000);
        const s = selectActivity(input({ at: when, recentKinds: [last], petId: m }));
        expect(s.kind).not.toBe(last);
      }
    }
  });

  it("durations are 3–15 real minutes by day; decorate obeys the daily cap; social needs a friend", () => {
    for (let m = 0; m < 60; m++) {
      const s = selectActivity(input({ at: new Date(at("09:00").getTime() + m * 11 * 60_000), petId: m }));
      expect(s.durationMs).toBeGreaterThanOrEqual(3 * 60_000);
      expect(s.durationMs).toBeLessThanOrEqual(15 * 60_000);
    }
    expect(candidates(input({ at: at("15:00"), canDecorate: false }))).not.toContain("decorate");
    expect(candidates(input({ at: at("15:00") }))).not.toContain("chat_friend");
    expect(candidates(input({ at: at("15:00"), friendAvailable: true }))).toContain("chat_friend");
  });

  it("agenda intents boost matching activities", () => {
    expect(intentBoost("stargaze", ["별 보러 관측대 가기"])).toBeGreaterThan(0);
    expect(intentBoost("fish", ["별 보러 관측대 가기"])).toBe(0);
  });
});

describe("diary text", () => {
  it("is Korean third person with correct particles", () => {
    expect(activityDiaryText("garden", "콩이")).toBe("콩이가 텃밭을 가꿨어");
    expect(activityDiaryText("read", "다온")).toBe("다온이 책을 읽었어");
    expect(activityDiaryText("chat_friend", "콩이", { partnerName: "별이" })).toBe("콩이가 광장 분수에서 별이랑 수다를 떨었어");
    expect(activityDiaryText("visit_friend", "별이", { partnerName: "콩이" })).toBe("별이가 콩이네 집에 놀러 갔어");
    expect(activityDiaryText("visit_friend", "콩이", { partnerName: "별이", host: true })).toBe("콩이가 놀러 온 별이를 반갑게 맞이했어");
  });
});

/* ───────── DB ───────── */

let seq = 0;
async function makeUser() {
  seq += 1;
  return prisma.user.create({ data: { nickname: `act${seq}`, birthYear: 2000, createdAt: at("00:01") } });
}
async function makePet(userId: number, category: "meal" | "saju", name: string) {
  return prisma.pet.create({
    data: {
      userId,
      track: category === "saju" ? "life" : "goal",
      category,
      name,
      species: category === "meal" ? "panda" : "spirit",
      genomeJson: "{}",
      createdAt: at("00:01"),
      room: { create: { themeId: "theme_study" } },
    },
  });
}

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await resetDb();
});

describe("activity engine", () => {
  it("social pairing sets withPetId both ways", async () => {
    const u = await makeUser();
    const a = await makePet(u.id, "meal", "콩이");
    const b = await makePet(u.id, "saju", "별이");
    for (const p of [a, b]) {
      await prisma.petActivity.create({
        data: { petId: p.id, kind: "daydream", startedAt: at("14:40"), endsAt: at("14:50"), needsAt: at("14:59"), eventsCheckedAt: at("14:59"), hunger: 90, energy: 90, fun: 90, social: 0 },
      });
    }
    await runActivityTick(at("15:00"), { userId: u.id });
    const ra = await prisma.petActivity.findUniqueOrThrow({ where: { petId: a.id } });
    const rb = await prisma.petActivity.findUniqueOrThrow({ where: { petId: b.id } });
    expect(["chat_friend", "visit_friend"]).toContain(ra.kind);
    expect(rb.kind).toBe(ra.kind);
    expect(ra.withPetId).toBe(b.id);
    expect(rb.withPetId).toBe(a.id);
    expect(ra.endsAt.getTime()).toBe(rb.endsAt.getTime());
    // Only one of the pair carries a thought bubble, so the two bubbles never stack on top of each other.
    expect([ra.thought, rb.thought].filter(Boolean)).toHaveLength(1);
    if (ra.kind === "visit_friend") {
      expect([ra.spot, rb.spot].sort()).toEqual(["friend_door", "home_door"]);
    } else {
      expect(ra.spot).toBe("plaza_fountain");
    }
    // when it ends, both diaries mention each other
    await runActivityTick(new Date(ra.endsAt.getTime() + 1000), { userId: u.id });
    const da = await listDiary(a.id);
    const db = await listDiary(b.id);
    expect(da.some((e) => e.text.includes("별이"))).toBe(true);
    expect(db.some((e) => e.text.includes("콩이"))).toBe(true);
  });

  it("dev-clock jumps advance activities without duplicate diary lines", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "meal", "콩이");
    await runActivityTick(at("10:00"), { userId: u.id });
    const first = await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } });
    await runActivityTick(at("10:01"), { userId: u.id });
    expect((await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } })).startedAt).toEqual(first.startedAt);

    await runActivityTick(at("14:00"), { userId: u.id }); // jump forward
    await runActivityTick(at("14:00"), { userId: u.id }); // same instant again
    const diary1 = await listDiary(p.id);
    expect(diary1.filter((e) => e.kind === first.kind && e.at === first.startedAt.toISOString())).toHaveLength(1);
    const second = await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } });
    expect(second.startedAt.toISOString()).toBe(at("14:00").toISOString());

    await runActivityTick(at("09:00"), { userId: u.id }); // jump backwards: restart, no diary
    expect(await prisma.petDiaryEntry.count({ where: { petId: p.id } })).toBe(diary1.length);
    const back = await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } });
    expect(back.startedAt.toISOString()).toBe(at("09:00").toISOString());
    const texts = (await listDiary(p.id)).map((e) => `${e.kind}@${e.at}`);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("night tick puts pets to bed", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "saju", "별이");
    await runActivityTick(at("23:30"), { userId: u.id });
    const r = await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } });
    expect(r.kind).toBe("sleep");
    expect(r.spot).toBe("room:bed");
  });

  it("meal logged → hunger up and the meal pet eats; life-state exposes activity and needs", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "meal", "콩이");
    await runActivityTick(at("12:00"), { userId: u.id });
    const before = await getActivityView(p.id, at("12:01"));
    await prisma.mealLog.create({ data: { petId: p.id, date: "2026-12-05", slot: "lunch", createdAt: at("12:02") } });
    await runActivityTick(at("12:03"), { userId: u.id });
    const r = await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } });
    expect(r.kind).toBe("eat");
    expect(r.hunger).toBeGreaterThan(before.needs.hunger);
    const dto = await getLifeStateDto(u.id, p.id, at("12:04"));
    expect(dto.activity?.kind).toBe("eat");
    expect(dto.activity?.label).toBe("냠냠 밥 먹는 중");
    expect(dto.needs?.hunger).toBeGreaterThan(0);
    expect((await listDiary(p.id)).some((e) => e.kind === "user_event")).toBe(true);
  });

  it("saju reading → the saju pet stargazes at night, reads the card by day", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "saju", "별이");
    await runActivityTick(at("19:00"), { userId: u.id });
    await prisma.lifeReading.create({ data: { petId: p.id, kind: "saju", sajuJson: "{}", summaryText: "x", createdAt: at("19:01") } });
    await runActivityTick(at("19:02"), { userId: u.id });
    expect((await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } })).kind).toBe("stargaze");

    const q = await makePet((await makeUser()).id, "saju", "달이");
    await runActivityTick(at("08:00"), { userId: q.userId });
    await prisma.lifeReading.create({ data: { petId: q.id, kind: "saju", sajuJson: "{}", summaryText: "x", createdAt: at("08:01") } });
    await runActivityTick(at("08:02"), { userId: q.userId });
    const r = await prisma.petActivity.findUniqueOrThrow({ where: { petId: q.id } });
    expect(["read", "stargaze"]).toContain(r.kind);
    expect(r.kind).toBe("read");
  });
});

describe("decorate", () => {
  it("only uses free, non-reserved tiles", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "meal", "콩이");
    const room = await prisma.petRoom.findUniqueOrThrow({ where: { petId: p.id } });
    // fill every tile except (7,7) and the reserved centre
    const fill = [] as { roomId: number; itemId: string; x: number; y: number }[];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if ((x === 7 && y === 7) || RESERVED_TILES.has(`${x},${y}`)) continue;
      fill.push({ roomId: room.id, itemId: "lamp_desk", x, y });
    }
    await prisma.placedFurniture.createMany({ data: fill });
    expect(freeTiles(fill)).toEqual([{ x: 7, y: 7 }]);
    await prisma.inventoryItem.create({ data: { userId: u.id, itemId: "desk_oak", type: "furniture", quantity: 1 } });
    const r = await decorateRoom(u.id, p.id, "콩이", () => 0.5);
    expect(r).toMatchObject({ action: "place", itemId: "desk_oak", x: 7, y: 7 });
    expect(r?.text).toContain("콩이가");
    // now full: nothing to do
    expect(await decorateRoom(u.id, p.id, "콩이", () => 0.5)).toBeNull();
    const placed = await prisma.placedFurniture.findMany({ where: { roomId: room.id } });
    expect(placed.some((f) => RESERVED_TILES.has(`${f.x},${f.y}`))).toBe(false);
  });

  it("moves an existing item when nothing spare is owned", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "meal", "콩이");
    const room = await prisma.petRoom.findUniqueOrThrow({ where: { petId: p.id } });
    await prisma.inventoryItem.create({ data: { userId: u.id, itemId: "lamp_desk", type: "furniture", quantity: 1 } });
    await prisma.placedFurniture.create({ data: { roomId: room.id, itemId: "lamp_desk", x: 0, y: 0 } });
    const r = await decorateRoom(u.id, p.id, "콩이", () => 0.99);
    expect(r?.action).toBe("move");
    const placed = await prisma.placedFurniture.findMany({ where: { roomId: room.id } });
    expect(placed).toHaveLength(1);
    expect(`${placed[0].x},${placed[0].y}`).not.toBe("0,0");
    expect(RESERVED_TILES.has(`${placed[0].x},${placed[0].y}`)).toBe(false);
  });

  it("decorate at most once per KST day", async () => {
    const u = await makeUser();
    const p = await makePet(u.id, "meal", "콩이");
    await prisma.petActivity.create({
      data: { petId: p.id, kind: "daydream", startedAt: at("09:00"), endsAt: at("09:00"), lastDecorateDate: "2026-12-05" },
    });
    for (let i = 0; i < 30; i++) {
      await runActivityTick(new Date(at("10:00").getTime() + i * 16 * 60_000), { userId: u.id });
      expect((await prisma.petActivity.findUniqueOrThrow({ where: { petId: p.id } })).kind).not.toBe("decorate");
    }
  });
});

describe("diary API", () => {
  it("lists newest first and is 404 cross-user", async () => {
    const u = await makeUser();
    const other = await makeUser();
    const p = await makePet(u.id, "meal", "콩이");
    await prisma.petDiaryEntry.createMany({
      data: [
        { petId: p.id, at: at("09:00"), kind: "garden", text: "콩이가 텃밭을 가꿨어" },
        { petId: p.id, at: at("10:00"), kind: "read", text: "콩이가 책을 읽었어" },
      ],
    });
    const res = await diaryGet(new Request(`http://localhost/api/pets/${p.id}/diary?nickname=${u.nickname}&limit=5`), {
      params: Promise.resolve({ id: String(p.id) }),
    });
    const body = await res.json();
    expect(body.entries.map((e: { kind: string }) => e.kind)).toEqual(["read", "garden"]);
    const cross = await diaryGet(new Request(`http://localhost/api/pets/${p.id}/diary?nickname=${other.nickname}`), {
      params: Promise.resolve({ id: String(p.id) }),
    });
    expect(cross.status).toBe(404);
  });
});
