import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";
import { STARTER_ROOM_BY_CATEGORY } from "@/lib/catalog";
import { subscribeUserEvents } from "@/lib/events";

import { GET as healthGet } from "@/app/api/health/route";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { GET as meGet } from "@/app/api/users/me/route";
import { GET as petsGet, POST as petsPost } from "@/app/api/pets/route";
import { GET as petGet, DELETE as petDelete } from "@/app/api/pets/[id]/route";
import { POST as desktopPost } from "@/app/api/pets/[id]/desktop/route";
import { GET as petTasksGet, POST as petTasksPost } from "@/app/api/pets/[id]/tasks/route";

describe("users, age gate, and two-track pets API", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("health endpoint returns ok and v2 version", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: "2.0.0" });
  });

  it("rejects_missing_birthYear_for_new_user", async () => {
    const res = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "newbie",
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data).toEqual({ ok: false, error: "birthyear_required" });
  });

  it("rejects_under_14_user", async () => {
    const currentYear = new Date().getFullYear();
    const res = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "youngkid",
        birthYear: currentYear - 13,
      })
    );
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data).toEqual({ ok: false, error: "under_age" });
  });

  it("allows 14+ new user, re-entry without birthYear, and /api/users/me summary", async () => {
    const enterRes = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "  sora  ",
        birthYear: 1998,
        birthDate: "1998-05-14",
        birthHour: 10,
      })
    );
    expect(enterRes.status).toBe(200);
    const entered = await enterRes.json();
    expect(entered.ok).toBe(true);
    expect(entered.user.nickname).toBe("sora");
    expect(entered.user.birthYear).toBe(1998);
    expect(entered.user.birthDate).toBe("1998-05-14");
    expect(entered.user.birthHour).toBe(10);
    expect(entered.pets).toEqual([]);

    const reenterRes = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "sora",
      })
    );
    expect(reenterRes.status).toBe(200);
    const reentered = await reenterRes.json();
    expect(reentered.ok).toBe(true);
    expect(reentered.user.id).toBe(entered.user.id);

    const meRes = await meGet(
      new Request("http://localhost/api/users/me?nickname=sora")
    );
    expect(meRes.status).toBe(200);
    const me = await meRes.json();
    expect(me.ok).toBe(true);
    expect(me.user.nickname).toBe("sora");
    expect(me.todaySummary).toBeDefined();
    expect(typeof me.todaySummary.completedToday).toBe("number");
  });

  it("enforces_max_8_active_pets", async () => {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "collector",
        birthYear: 1995,
      })
    );

    for (let i = 1; i <= 8; i++) {
      const res = await petsPost(
        createJsonRequest("http://localhost/api/pets", {
          nickname: "collector",
          track: i % 2 === 0 ? "life" : "goal",
          category: i % 2 === 0 ? "saju" : "study",
          name: `펫 ${i}`,
          species: "fox",
        })
      );
      expect(res.status).toBe(201);
    }

    const ninthRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "collector",
        track: "goal",
        category: "study",
        name: "아홉번째",
        species: "cat",
      })
    );
    expect(ninthRes.status).toBe(400);
    expect(await ninthRes.json()).toEqual({
      ok: false,
      error: "pet_limit_reached",
    });
  });

  it("pet_creation_provisions_themed_room_and_starter_props", async () => {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "hana",
        birthYear: 1999,
      })
    );

    const createRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "hana",
        track: "goal",
        category: "study",
        name: "공부 여우 루미",
        species: "fox",
        goalTitle: "토익 900점",
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.ok).toBe(true);
    expect(created.pet.name).toBe("공부 여우 루미");
    expect(created.pet.formStage).toBe(1);
    expect(created.pet.level).toBe(1);

    const starter = STARTER_ROOM_BY_CATEGORY.study;
    expect(created.pet.room.themeId).toBe(starter.themeId);
    expect(created.pet.room.furniture.length).toBe(starter.furniture.length);

    const user = await prisma.user.findUnique({
      where: { nickname: "hana" },
      include: { inventory: true },
    });
    expect(user?.activePetId).toBe(created.pet.id);
    const themeInv = user?.inventory.find((i) => i.itemId === starter.themeId);
    expect(themeInv?.type).toBe("room_theme");
    expect(themeInv?.quantity).toBe(1);

    for (const f of starter.furniture) {
      const inv = user?.inventory.find((i) => i.itemId === f.itemId);
      expect(inv?.type).toBe("furniture");
      expect(inv?.quantity).toBeGreaterThanOrEqual(1);
    }

    const listRes = await petsGet(
      new Request("http://localhost/api/pets?nickname=hana")
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.pets).toHaveLength(1);
  });

  it("cross_user_pet_access_returns_404", async () => {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "alice",
        birthYear: 1998,
      })
    );
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "bob",
        birthYear: 1997,
      })
    );

    const createdRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "alice",
        track: "goal",
        category: "study",
        name: "앨리스 여우",
        species: "fox",
      })
    );
    const { pet } = await createdRes.json();

    const getRes = await petGet(
      new Request(`http://localhost/api/pets/${pet.id}?nickname=bob`),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(getRes.status).toBe(404);

    const delRes = await petDelete(
      new Request(`http://localhost/api/pets/${pet.id}?nickname=bob`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(delRes.status).toBe(404);

    const deskRes = await desktopPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/desktop`, {
        nickname: "bob",
        isOnDesktop: true,
      }),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(deskRes.status).toBe(404);

    const tasksGetRes = await petTasksGet(
      new Request(`http://localhost/api/pets/${pet.id}/tasks?nickname=bob`),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(tasksGetRes.status).toBe(404);

    const taskCreateRes = await petTasksPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/tasks`, {
        nickname: "bob",
        title: "훔친 태스크",
        difficulty: 1,
      }),
      { params: Promise.resolve({ id: String(pet.id) }) }
    );
    expect(taskCreateRes.status).toBe(404);
  });

  it("handles desktop toggle (exclusive per user + SSE) and delete activePetId reassignment", async () => {
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "mina",
        birthYear: 1996,
      })
    );

    const p1Res = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "mina",
        track: "goal",
        category: "study",
        name: "첫째",
        species: "fox",
      })
    );
    const p2Res = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "mina",
        track: "life",
        category: "saju",
        name: "둘째",
        species: "spirit",
      })
    );
    const { pet: p1 } = await p1Res.json();
    const { pet: p2 } = await p2Res.json();

    const events: string[] = [];
    const unsub = subscribeUserEvents("mina", (ev) => events.push(ev.type));

    const d1 = await desktopPost(
      createJsonRequest(`http://localhost/api/pets/${p1.id}/desktop`, {
        nickname: "mina",
        isOnDesktop: true,
      }),
      { params: Promise.resolve({ id: String(p1.id) }) }
    );
    expect(d1.status).toBe(200);

    const d2 = await desktopPost(
      createJsonRequest(`http://localhost/api/pets/${p2.id}/desktop`, {
        nickname: "mina",
        isOnDesktop: true,
      }),
      { params: Promise.resolve({ id: String(p2.id) }) }
    );
    expect(d2.status).toBe(200);
    unsub();

    expect(events).toEqual(["desktop_toggled", "desktop_toggled"]);

    // Up to 2 desktop pets (spec §10.2): both stay on.
    expect((await prisma.pet.findUnique({ where: { id: p1.id } }))?.isOnDesktop).toBe(true);
    expect((await prisma.pet.findUnique({ where: { id: p2.id } }))?.isOnDesktop).toBe(true);

    // A third summon evicts the least recently updated one (p1).
    const p3Res = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "mina",
        track: "life",
        category: "saju",
        name: "셋째",
        species: "owl",
      })
    );
    const { pet: p3 } = await p3Res.json();
    await new Promise((r) => setTimeout(r, 5));
    await prisma.pet.update({ where: { id: p2.id }, data: { name: "둘째" } });
    const d3 = await desktopPost(
      createJsonRequest(`http://localhost/api/pets/${p3.id}/desktop`, {
        nickname: "mina",
        isOnDesktop: true,
      }),
      { params: Promise.resolve({ id: String(p3.id) }) }
    );
    expect(d3.status).toBe(200);
    const dbP1 = await prisma.pet.findUnique({ where: { id: p1.id } });
    const dbP2 = await prisma.pet.findUnique({ where: { id: p2.id } });
    expect(dbP1?.isOnDesktop).toBe(false);
    expect(dbP2?.isOnDesktop).toBe(true);
    expect((await prisma.pet.findUnique({ where: { id: p3.id } }))?.isOnDesktop).toBe(true);

    // Delete p1 (the activePetId) -> activePetId reassigns to p2
    const delRes = await petDelete(
      new Request(`http://localhost/api/pets/${p1.id}?nickname=mina`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: String(p1.id) }) }
    );
    expect(delRes.status).toBe(200);

    const userAfter = await prisma.user.findUnique({
      where: { nickname: "mina" },
    });
    expect(userAfter?.activePetId).toBe(p2.id);
  });

  it("rejects coerced non-numeric birthHour values and treats whitespace-only as null", async () => {
    for (const badHour of [false, true, [5], { hour: 5 }, "abc", "1e1"]) {
      const res = await enterPost(
        createJsonRequest("http://localhost/api/users/enter", {
          nickname: "hourcheck",
          birthYear: 1998,
          birthHour: badHour,
        })
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        ok: false,
        error: "invalid_birthhour",
      });
    }

    const wsRes = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "hourcheck",
        birthYear: 1998,
        birthHour: "   ",
      })
    );
    expect(wsRes.status).toBe(200);
    const wsData = await wsRes.json();
    expect(wsData.user.birthHour).toBeNull();
  });

  it("blocks unsafe crisis, eating-disorder, extreme diet, and minor weight-loss goalTitle at pet adoption", async () => {
    const currentYear = new Date().getFullYear();
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "adult_adopt",
        birthYear: currentYear - 25,
      })
    );
    await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname: "minor_adopt",
        birthYear: currentYear - 15,
      })
    );

    // 1. Crisis goalTitle blocked at adoption (any category)
    const crisisRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "adult_adopt",
        track: "goal",
        category: "study",
        name: "루미",
        species: "fox",
        goalTitle: "너무 힘들어서 죽고 싶어",
      })
    );
    expect(crisisRes.status).toBe(400);
    const crisisJson = await crisisRes.json();
    expect(crisisJson.ok).toBe(false);
    expect(crisisJson.safetyBlocked).toBe(true);
    expect(crisisJson.safetyKind).toBe("crisis");
    expect(crisisJson.message).toContain("109");

    // 2. Eating disorder goalTitle blocked at adoption
    const edRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "adult_adopt",
        track: "goal",
        category: "diet",
        name: "탄이",
        species: "shiba",
        goalTitle: "먹토로 살 빼기",
      })
    );
    expect(edRes.status).toBe(400);
    const edJson = await edRes.json();
    expect(edJson.ok).toBe(false);
    expect(edJson.safetyBlocked).toBe(true);
    expect(edJson.safetyKind).toBe("eating_disorder");

    // 3. Adult extreme diet / rapid weight loss blocked at adoption
    const extremeRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "adult_adopt",
        track: "goal",
        category: "diet",
        name: "탄이",
        species: "shiba",
        goalTitle: "10일 만에 10kg 감량",
      })
    );
    expect(extremeRes.status).toBe(400);
    const extremeJson = await extremeRes.json();
    expect(extremeJson.ok).toBe(false);
    expect(extremeJson.error).toBe("diet_extreme_blocked");
    expect(extremeJson.safetyBlocked).toBe(true);

    // 4. Minor moderate weight-loss goalTitle blocked as minor_diet across categories
    for (const category of ["diet", "study"] as const) {
      const minorRes = await petsPost(
        createJsonRequest("http://localhost/api/pets", {
          nickname: "minor_adopt",
          track: "goal",
          category,
          name: "별이",
          species: "cat",
          goalTitle: "한 달 동안 3kg 감량 다이어트",
        })
      );
      expect(minorRes.status).toBe(400);
      const minorJson = await minorRes.json();
      expect(minorJson.ok).toBe(false);
      expect(minorJson.error).toBe("diet_minor_blocked");
      expect(minorJson.safetyBlocked).toBe(true);
    }

    // Nothing unsafe should have been persisted
    const adultUser = await prisma.user.findUniqueOrThrow({
      where: { nickname: "adult_adopt" },
      include: { pets: true },
    });
    const minorUser = await prisma.user.findUniqueOrThrow({
      where: { nickname: "minor_adopt" },
      include: { pets: true },
    });
    expect(adultUser.pets).toHaveLength(0);
    expect(minorUser.pets).toHaveLength(0);
    expect(await prisma.goalPlan.count()).toBe(0);

    // 5. Minor healthy habit diet goal succeeds (201)
    const healthyMinorRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname: "minor_adopt",
        track: "goal",
        category: "diet",
        name: "건강시바",
        species: "shiba",
        goalTitle: "매일 물 1.5L 마시고 30분 걷기",
      })
    );
    expect(healthyMinorRes.status).toBe(201);
  });
});
