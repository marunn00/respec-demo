import { describe, expect, it } from "vitest";
import { giftNoteFor } from "@/lib/gifts";
import { COLLECTION_CATALOG } from "@/lib/collections";
import { runMealDialogueTurn } from "@/lib/meal/dialogue";
import { eunNeun } from "@/lib/weather/petCopy";
import { seedDatabase } from "../../prisma/seed";
import { prisma, resetDb } from "../helpers/db";

const PLACEHOLDER_RE = /\([을를이가과와은는]\)/;

describe("josa particles in gifts and demo seed", () => {
  it("formats gift notes with batchim-aware subject and object particles and zero placeholders", () => {
    expect(giftNoteFor("별이", "stargaze", "별숲 오로라 리본")).toBe(
      "밤하늘을 바라보다가 별이가 별숲 오로라 리본을 담아 왔어"
    );
    expect(giftNoteFor("다온", "fish", "별집게")).toBe(
      "부두에서 낚시하다가 다온이 별집게를 건져 왔어"
    );
    expect(giftNoteFor("콩이", "garden", "향긋한 바질 잎")).toBe(
      "텃밭을 돌보다가 콩이가 향긋한 바질 잎을 찾아냈어"
    );
    expect(giftNoteFor("구름이", "stroll", "은빛 붕어")).toBe(
      "섬을 산책하다가 구름이가 은빛 붕어를 주워 왔어"
    );

    for (const item of COLLECTION_CATALOG) {
      for (const petName of ["별이", "다온"]) {
        for (const kind of ["fish", "garden", "stargaze", "stroll"]) {
          expect(giftNoteFor(petName, kind, item.name)).not.toMatch(PLACEHOLDER_RE);
        }
      }
    }
  });

  it("seeds demo pet gifts without raw particle placeholders", async () => {
    await resetDb();
    await seedDatabase({ variant: "v3" });
    const gifts = await prisma.petGift.findMany();
    expect(gifts.length).toBeGreaterThanOrEqual(3);
    for (const gift of gifts) {
      expect(gift.note).not.toMatch(PLACEHOLDER_RE);
    }
  });

  it("formats unmatched meal dialogue reply with batchim-aware 은/는 particles via eunNeun", async () => {
    expect(eunNeun("두바이초코")).toBe("두바이초코는");
    expect(eunNeun("마라탕후루컵")).toBe("마라탕후루컵은");

    await resetDb();
    const user = await prisma.user.create({
      data: { nickname: "meal_josa", birthYear: 1998 },
    });
    const pet = await prisma.pet.create({
      data: {
        userId: user.id,
        track: "goal",
        category: "meal",
        name: "콩이",
        species: "panda",
        genomeJson: "{}",
        mealProfile: {
          create: { sex: "F", heightCm: 162, activity: 2, mode: "balance", showKcal: true },
        },
      },
    });

    const noLlm = { sparkApiKey: "", skipLocal: true, skipOllama: true };
    const resNoBatchim = await runMealDialogueTurn({
      userId: user.id,
      petId: pet.id,
      message: "두바이초코 먹었어",
      config: noLlm,
    });
    expect(resNoBatchim?.intent).toBe("meal_draft");
    expect(resNoBatchim?.reply).toContain("두바이초코는 아직 내 음식 목록에 없어");
    expect(resNoBatchim?.reply).not.toMatch(PLACEHOLDER_RE);

    const resBatchim = await runMealDialogueTurn({
      userId: user.id,
      petId: pet.id,
      message: "딸기탕후루컵 먹었어",
      config: noLlm,
    });
    expect(resBatchim?.intent).toBe("meal_draft");
    expect(resBatchim?.reply).toContain("딸기탕후루컵은 아직 내 음식 목록에 없어");
    expect(resBatchim?.reply).not.toMatch(PLACEHOLDER_RE);
  });
});
