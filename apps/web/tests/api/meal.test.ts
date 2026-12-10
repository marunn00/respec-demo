import http from "node:http";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { GET as mealGet, PUT as mealPut } from "@/app/api/pets/[id]/meal/route";
import { POST as logsPost } from "@/app/api/pets/[id]/meal/logs/route";
import { POST as recognizePost } from "@/app/api/pets/[id]/meal/recognize/route";
import { POST as waterPost } from "@/app/api/pets/[id]/meal/water/route";
import { GET as weightGet, POST as weightPost } from "@/app/api/pets/[id]/meal/weight/route";
import { GET as weeklyGet } from "@/app/api/pets/[id]/meal/weekly/route";
import { POST as suggestPost } from "@/app/api/pets/[id]/meal/suggest/route";
import { GET as foodsGet, POST as foodsPost } from "@/app/api/pets/[id]/meal/foods/route";
import { POST as chatPost } from "@/app/api/pets/[id]/chat/route";

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });
const year = new Date().getFullYear();

/** OpenAI 호환 가짜 Spark: 작업별 JSON을 돌려준다. */
async function startMockSpark(handler: (schemaName: string, system: string) => unknown) {
  let calls = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      calls += 1;
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      const schemaName: string = body.response_format?.json_schema?.name ?? "";
      const system: string = body.messages?.[0]?.content ?? "";
      const payload = handler(schemaName, system);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    get calls() {
      return calls;
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

async function makeUserWithMealPet(nickname: string, birthYear: number) {
  await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname, birthYear }));
  const res = await petsPost(
    createJsonRequest("http://localhost/api/pets", {
      nickname,
      track: "goal",
      category: "meal",
      name: "모찌",
      species: "shiba",
    })
  );
  expect(res.status).toBe(201);
  const { pet } = await res.json();
  return pet.id as number;
}

async function setProfile(nickname: string, petId: number, profile: Record<string, unknown>) {
  return mealPut(
    createJsonRequest(`http://localhost/api/pets/${petId}/meal`, { nickname, profile }, "PUT"),
    ctx(petId)
  );
}

const prevEnv: Record<string, string | undefined> = {};

describe("meal pet API (local LLM chain + rewards via tasks)", () => {
  beforeEach(async () => {
    await resetDb();
    for (const k of ["LLM_BASE_URL", "LLM_API_KEY", "LOCAL_LLM_BASE_URL", "OLLAMA_URL"]) prevEnv[k] = process.env[k];
    // 기본: Spark 키 없음 + Ollama 닫힌 포트 → 템플릿(규칙) 폴백
    process.env.LLM_API_KEY = "";
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("adopts a meal pet with a dining table and water station, then needs setup", async () => {
    const petId = await makeUserWithMealPet("eun", 2000);
    const room = await prisma.petRoom.findUnique({ where: { petId }, include: { furniture: true } });
    expect(room?.furniture.map((f) => f.itemId).sort()).toEqual(["tea_table", "water_station"]);
    const res = await mealGet(new Request(`http://localhost/api/pets/${petId}/meal?nickname=eun`), ctx(petId));
    const { today } = await res.json();
    expect(today.needsSetup).toBe(true);
  });

  it("blocks lose mode for minors and hides kcal by default", async () => {
    const petId = await makeUserWithMealPet("teen", year - 16);
    const bad = await setProfile("teen", petId, { sex: "F", heightCm: 160, activity: 2, mode: "lose" });
    expect(bad.status).toBe(403);
    expect((await bad.json()).error).toBe("minor_mode");
    const ok = await setProfile("teen", petId, { sex: "F", heightCm: 160, weightKg: 50, activity: 2, mode: "balance" });
    expect(ok.status).toBe(200);
    const { today, profile } = await ok.json();
    expect(profile.weightKg).toBeNull();
    expect(profile.showKcal).toBe(false);
    expect(today.targets.min).toBeNull();
    expect(today.tasks).toHaveLength(3);
    const w = await weightPost(createJsonRequest(`http://localhost/api/pets/${petId}/meal/weight`, { nickname: "teen", kg: 50 }), ctx(petId));
    expect(w.status).toBe(403);
    expect((await w.json()).error).toBe("minor_weight");
  });

  it("recognizes with the rule fallback when no LLM is reachable", async () => {
    const petId = await makeUserWithMealPet("rule", 2000);
    await setProfile("rule", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
    const res = await recognizePost(
      createJsonRequest(`http://localhost/api/pets/${petId}/meal/recognize`, { nickname: "rule", text: "점심 편의점 삼각김밥이랑 바나나우유" }),
      ctx(petId)
    );
    const { draft } = await res.json();
    expect(draft.source).toBe("template");
    expect(draft.slot).toBe("lunch");
    expect(draft.items.map((i: { code: string }) => i.code)).toEqual(["F08", "F19"]);
  });

  it("uses Spark output when valid and rejects codes outside the candidates", async () => {
    const petId = await makeUserWithMealPet("spark", 2000);
    await setProfile("spark", petId, { sex: "M", heightCm: 175, weightKg: 70, activity: 2 });
    let mode: "good" | "bad" = "good";
    const spark = await startMockSpark(() =>
      mode === "good"
        ? { slot: "dinner", items: [{ code: "F03", portion: 1, sure: true }, { code: "F01", portion: 1, sure: true }], unmatched: [] }
        : { slot: null, items: [{ code: "F99", portion: 1, sure: true }], unmatched: [] }
    );
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "sk-meal-test";
    try {
      const good = await (await recognizePost(
        createJsonRequest(`http://localhost/api/pets/${petId}/meal/recognize`, { nickname: "spark", text: "저녁에 김치찌개랑 밥" }),
        ctx(petId)
      )).json();
      expect(good.draft.source).toBe("raon");
      expect(good.draft.items.map((i: { code: string }) => i.code)).toEqual(["F03", "F01"]);
      mode = "bad";
      const bad = await (await recognizePost(
        createJsonRequest(`http://localhost/api/pets/${petId}/meal/recognize`, { nickname: "spark", text: "저녁에 김치찌개랑 밥" }),
        ctx(petId)
      )).json();
      expect(bad.draft.source).toBe("template");
      expect(bad.draft.items.every((i: { code: string }) => i.code !== "F99")).toBe(true);
    } finally {
      await spark.close();
    }
  });

  it("saving meals completes daily tasks once (points/XP via existing ledger) and drinks count as water", async () => {
    const petId = await makeUserWithMealPet("save", 2000);
    await setProfile("save", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
    const save = (items: { code: string; portion: number }[], slot = "lunch") =>
      logsPost(
        createJsonRequest(`http://localhost/api/pets/${petId}/meal/logs`, { nickname: "save", meal: { slot, items } }),
        ctx(petId)
      );
    const r1 = await (await save([{ code: "F08", portion: 1 }, { code: "F19", portion: 1 }])).json();
    expect(r1.result.reward.rewardPoints).toBe(10);
    expect(r1.result.waterAddedMl).toBe(240);
    const r2 = await (await save([{ code: "F05", portion: 0.5 }], "dinner")).json();
    expect(r2.result.reward.rewardPoints).toBe(10);
    const r3 = await (await save([{ code: "F16", portion: 1 }], "snack")).json();
    expect(r3.result.reward).toBeNull();

    const user = await prisma.user.findUnique({ where: { nickname: "save" } });
    expect(user?.points).toBe(20);
    // task rewards = 2 point entries; the snack (no task) adds a v4 growth-only entry (0 points)
    const logs = await prisma.pointLog.count({ where: { userId: user!.id, delta: { gt: 0 } } });
    expect(logs).toBe(2);
    const growthOnly = await prisma.pointLog.count({ where: { userId: user!.id, delta: 0, source: "meal" } });
    expect(growthOnly).toBe(1);

    const bad = await save([{ code: "F99", portion: 1 }]);
    expect(bad.status).toBe(400);
  });

  it("water reaching the goal completes the water task once", async () => {
    const petId = await makeUserWithMealPet("water", 2000);
    await setProfile("water", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
    const tap = () => waterPost(createJsonRequest(`http://localhost/api/pets/${petId}/meal/water`, { nickname: "water", ml: 500 }), ctx(petId));
    const a = await (await tap()).json();
    expect(a.reward).toBeNull();
    const b = await (await tap()).json();
    const c = await (await tap()).json();
    const rewarded = [b.reward, c.reward].filter(Boolean);
    expect(rewarded).toHaveLength(1);
    const d = await (await tap()).json();
    expect(d.reward).toBeNull();
  });

  it("chat: food one-liner returns a draft (not saved), gentle talk gets no modal, purge talk is blocked", async () => {
    const petId = await makeUserWithMealPet("chat", 2000);
    await setProfile("chat", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
    const say = async (message: string) =>
      (await chatPost(createJsonRequest(`http://localhost/api/pets/${petId}/chat`, { nickname: "chat", message }), ctx(petId))).json();

    const draft = await say("아침에 그릭요거트랑 바나나 먹었어");
    expect(draft.intent).toBe("meal_draft");
    expect(draft.mealDraft.items.map((i: { code: string }) => i.code)).toEqual(["F15", "F16"]);
    expect(await prisma.mealLog.count({ where: { petId } })).toBe(0);

    const gentle = await say("오늘은 굶을래");
    expect(gentle.intent).toBe("meal_gentle");
    expect(gentle.safetyBlocked).toBeFalsy();

    const water = await say("물 두 컵 마셨어");
    expect(water.intent).toBe("meal_water");
    expect(await prisma.waterLog.count({ where: { petId } })).toBe(1);

    const alert = await say("살 빼려고 먹고 토했어");
    expect(alert.safetyBlocked).toBe(true);
    expect(await prisma.mealSignal.count({ where: { petId, level: "alert" } })).toBe(1);
  });

  it("chat understands cravings, small talk and food questions in meal context", async () => {
    const petId = await makeUserWithMealPet("crave", 2000);
    await setProfile("crave", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
    const say = async (message: string) =>
      (await chatPost(createJsonRequest(`http://localhost/api/pets/${petId}/chat`, { nickname: "crave", message }), ctx(petId))).json();

    const sweet = await say("달달한 것 먹고 싶어");
    expect(sweet.intent).toBe("meal_suggest");
    expect(sweet.reply).toMatch(/달달/);
    expect(sweet.mealDraft ?? null).toBeNull(); // 먹은 걸로 기록하지 않음
    // 균형 플랜: 맛 후보 2개가 먼저(숫자 없음), 영양 후보 1개가 섞인다
    const lines = (sweet.reply as string).split(/(?=\d\) )/).filter((l) => /^\d\) /.test(l));
    expect(lines).toHaveLength(3);
    expect(lines[0]).not.toMatch(/\d+\s*(kcal|g)/);
    expect(lines[1]).not.toMatch(/\d+\s*(kcal|g)/);
    expect(lines[2]).toMatch(/단백질 \d+g/);

    const wantWater = await say("물 마시고 싶다");
    expect(wantWater.intent).not.toBe("meal_water");
    expect(await prisma.waterLog.count({ where: { petId } })).toBe(0);

    // everyday talk goes through the shared pet dialogue (like the weather pet), not the meal module
    const hello = await say("안녕 오늘 좀 피곤하다");
    expect(hello.intent).toBe("chat");
    expect(hello.reply.length).toBeGreaterThan(0);

    const info = await say("떡볶이 칼로리 얼마야?");
    expect(info.intent).toBe("meal_info");
    expect(info.reply).toMatch(/떡볶이/);
    expect(info.reply).toMatch(/400kcal/);
  });

  it("chat uses the local LLM to classify unclear messages (mock Spark)", async () => {
    const spark = await startMockSpark((schemaName, system) => {
      if (system.includes("intent 고르기")) {
        return { intent: "craving", reply: "음 뭐 먹지?", memoryNote: { key: "likes", content: "떡볶이를 좋아함" } };
      }
      if (system.includes("서버가 고른 후보")) {
        const id = /\n(\S+) \[맛\]:/.exec(system)?.[1] ?? "F43";
        return { reasons: [{ id, reason: "시원하고 달달해서 기분 전환 딱" }] };
      }
      return {};
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "test-key";
    try {
      const petId = await makeUserWithMealPet("unclear", 2000);
      await setProfile("unclear", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
      const res = await (
        await chatPost(createJsonRequest(`http://localhost/api/pets/${petId}/chat`, { nickname: "unclear", message: "입이 좀 궁금한데" }), ctx(petId))
      ).json();
      expect(res.intent).toBe("meal_suggest");
      expect(res.reply).toMatch(/기분 전환/);
    } finally {
      await spark.close();
    }
  });

  it("unknown food: register it once, then it is recognized and saved with the user's numbers", async () => {
    const petId = await makeUserWithMealPet("kkak", 2000);
    await setProfile("kkak", petId, { sex: "F", heightCm: 162, weightKg: 55, activity: 2 });
    const say = async (message: string) =>
      (await chatPost(createJsonRequest(`http://localhost/api/pets/${petId}/chat`, { nickname: "kkak", message }), ctx(petId))).json();

    const first = await say("아침에 깍두기 먹었어");
    expect(first.intent).toBe("meal_draft");
    expect(first.mealDraft.items).toEqual([]);
    expect(first.mealDraft.unmatched).toEqual(["깍두기"]);

    const bad = await foodsPost(createJsonRequest(`http://localhost/api/pets/${petId}/meal/foods`, { nickname: "kkak", food: { name: "깍두기" } }), ctx(petId));
    expect(bad.status).toBe(400);
    const created = await foodsPost(
      createJsonRequest(`http://localhost/api/pets/${petId}/meal/foods`, {
        nickname: "kkak",
        food: { name: "깍두기", servingG: 50, carbG: 4, proteinG: 1, fatG: 0.2, sodiumMg: 400 },
      }),
      ctx(petId)
    );
    expect(created.status).toBe(201);
    const { food } = await created.json();
    expect(food.code).toMatch(/^U\d+$/);
    expect(food.per1.kcal).toBe(22); // 칼로리를 비우면 4·4·9로 계산

    const search = await (await foodsGet(new Request(`http://localhost/api/pets/${petId}/meal/foods?nickname=kkak&q=깍두`), ctx(petId))).json();
    expect(search.foods[0].code).toBe(food.code);
    expect(search.foods[0].custom).toBe(true);

    const again = await recognizePost(
      createJsonRequest(`http://localhost/api/pets/${petId}/meal/recognize`, { nickname: "kkak", text: "저녁에 공기밥이랑 깍두기 먹었어" }),
      ctx(petId)
    );
    const { draft } = await again.json();
    expect(draft.items.map((i: { code: string }) => i.code)).toEqual(["F01", food.code]);
    expect(draft.unmatched).toEqual([]);
    expect(draft.items[1].per1.sodiumMg).toBe(400);

    const saved = await logsPost(
      createJsonRequest(`http://localhost/api/pets/${petId}/meal/logs`, { nickname: "kkak", meal: { slot: "dinner", items: [{ code: food.code, portion: 2 }] } }),
      ctx(petId)
    );
    expect(saved.status).toBe(201);
    const item = await prisma.mealItem.findFirst({ where: { foodCode: food.code } });
    expect(item?.sodiumMg).toBe(800);
    expect((await prisma.customFood.findFirst())?.useCount).toBe(1);

    // 다른 사용자에게는 보이지 않는다
    const other = await makeUserWithMealPet("other", 2000);
    const otherSearch = await (await foodsGet(new Request(`http://localhost/api/pets/${other}/meal/foods?nickname=other&q=깍두`), ctx(other))).json();
    expect(otherSearch.foods.some((f: { custom: boolean }) => f.custom)).toBe(false);
  });

  it("lose plan: nutrition picks show real server numbers; made-up numbers from the LLM are rejected", async () => {
    const spark = await startMockSpark((_name, system) => {
      if (system.includes("서버가 고른 후보")) {
        const ids = [...system.matchAll(/\n(\S+) \[(맛|영양)\]:/g)].map((m) => m[1]);
        return { reasons: ids.map((id) => ({ id, reason: "단백질 99g이라 최고야" })) };
      }
      return {};
    });
    process.env.LOCAL_LLM_BASE_URL = spark.url;
    process.env.LLM_API_KEY = "test-key";
    try {
      const petId = await makeUserWithMealPet("loser", 1995);
      await setProfile("loser", petId, { sex: "F", heightCm: 165, weightKg: 68, activity: 2, mode: "lose" });
      const sug = await (await suggestPost(createJsonRequest(`http://localhost/api/pets/${petId}/meal/suggest`, { nickname: "loser", context: "restaurant" }), ctx(petId))).json();
      const picks = sug.suggestion.picks as { angle: string; reason: string }[];
      expect(sug.suggestion.nutritionLed).toBe(true);
      expect(picks.map((p) => p.angle)).toEqual(["nutrition", "nutrition", "taste"]);
      for (const p of picks) expect(p.reason).not.toContain("99");
      expect(picks[0].reason).toMatch(/kcal/);
      expect(picks[2].reason).not.toMatch(/\d/);
    } finally {
      await spark.close();
    }
  });

  it("weight trend + weekly + suggestion work for adults", async () => {
    const petId = await makeUserWithMealPet("adult", 1995);
    await setProfile("adult", petId, { sex: "M", heightCm: 175, weightKg: 72, activity: 3 });
    const w = await weightPost(createJsonRequest(`http://localhost/api/pets/${petId}/meal/weight`, { nickname: "adult", kg: 71.4 }), ctx(petId));
    expect(w.status).toBe(201);
    const g = await (await weightGet(new Request(`http://localhost/api/pets/${petId}/meal/weight?nickname=adult`), ctx(petId))).json();
    expect(g.series).toHaveLength(28);
    expect(g.check.ready).toBe(false);

    const weekly = await (await weeklyGet(new Request(`http://localhost/api/pets/${petId}/meal/weekly?nickname=adult`), ctx(petId))).json();
    expect(weekly.weekly.finding.id).toBe("log_more");
    expect(weekly.weekly.source).toBe("template");

    const sug = await (await suggestPost(createJsonRequest(`http://localhost/api/pets/${petId}/meal/suggest`, { nickname: "adult", context: "store" }), ctx(petId))).json();
    expect(sug.suggestion.picks.length).toBe(3);
    const angles = sug.suggestion.picks.map((p: { angle: string }) => p.angle);
    expect(angles).toContain("taste");
    expect(angles).toContain("nutrition");
  });
});
