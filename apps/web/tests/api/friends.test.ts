import { describe, it, expect, beforeEach } from "vitest";
import { resetDb, createJsonRequest, prisma } from "../helpers/db";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import {
  GET as friendsGet,
  POST as friendsPost,
} from "@/app/api/friends/route";
import { GET as friendDetailGet } from "@/app/api/friends/[nickname]/route";
import {
  GET as guestbookGet,
  POST as guestbookPost,
} from "@/app/api/friends/[nickname]/guestbook/route";

describe("friends and guestbook API", () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function createUserWithPet(
    nickname: string,
    petName: string,
    category = "study",
    species = "fox",
    track: "goal" | "life" = "goal"
  ) {
    const enterRes = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", {
        nickname,
        birthYear: 1998,
      })
    );
    expect(enterRes.status).toBe(200);
    const { user } = await enterRes.json();

    const petRes = await petsPost(
      createJsonRequest("http://localhost/api/pets", {
        nickname,
        track,
        category,
        name: petName,
        species,
      })
    );
    expect(petRes.status).toBe(201);
    const { pet } = await petRes.json();
    return { user, pet };
  }

  it("lists_friends_and_reads_decorated_friend_rooms", async () => {
    const { user: demo } = await createUserWithPet("demo", "루미", "study", "fox");
    const { user: jisu, pet: mocha } = await createUserWithPet(
      "jisu",
      "모카",
      "compat",
      "cat",
      "life"
    );
    const { user: minsu } = await createUserWithPet(
      "minsu",
      "노아",
      "travel",
      "owl"
    );

    // Decorate jisu's pet with wearable and room furniture
    await prisma.pet.update({
      where: { id: mocha.id },
      data: {
        wearablesJson: JSON.stringify({
          head: "hat_beret",
          face: "glasses_round",
          back: null,
        }),
      },
    });
    await prisma.placedFurniture.create({
      data: {
        roomId: mocha.room.id,
        itemId: "crystal_orb",
        x: 6,
        y: 5,
        rotation: 90,
      },
    });

    // Add friendships via POST /api/friends
    const add1 = await friendsPost(
      createJsonRequest("http://localhost/api/friends", {
        nickname: "demo",
        friendNickname: "jisu",
      })
    );
    expect(add1.status).toBe(201);

    const add2 = await friendsPost(
      createJsonRequest("http://localhost/api/friends", {
        nickname: "demo",
        friendNickname: "minsu",
      })
    );
    expect(add2.status).toBe(201);

    // Cannot add self as friend
    const addSelf = await friendsPost(
      createJsonRequest("http://localhost/api/friends", {
        nickname: "demo",
        friendNickname: "demo",
      })
    );
    expect(addSelf.status).toBe(400);

    // List friends
    const listRes = await friendsGet(
      new Request("http://localhost/api/friends?nickname=demo")
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.ok).toBe(true);
    expect(listData.friends).toHaveLength(2);
    expect(
      listData.friends.map((f: { nickname: string }) => f.nickname)
    ).toEqual(["jisu", "minsu"]);

    const jisuEntry = listData.friends.find(
      (f: { nickname: string }) => f.nickname === "jisu"
    );
    expect(jisuEntry.activePet.name).toBe("모카");
    expect(jisuEntry.activePet.wearables.head).toBe("hat_beret");
    expect(jisuEntry.activePet.room.themeId).toBe("theme_teahouse");

    // Read decorated friend room detail
    const detailRes = await friendDetailGet(
      new Request("http://localhost/api/friends/jisu?nickname=demo"),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(detailRes.status).toBe(200);
    const detailData = await detailRes.json();
    expect(detailData.ok).toBe(true);
    expect(detailData.friend.id).toBe(jisu.id);
    expect(detailData.friend.nickname).toBe("jisu");
    expect(detailData.activePet.id).toBe(mocha.id);
    expect(detailData.activePet.wearables).toEqual({
      head: "hat_beret",
      face: "glasses_round",
      back: null,
    });
    expect(detailData.activePet.room.furniture.length).toBeGreaterThanOrEqual(3);
    expect(
      detailData.activePet.room.furniture.some(
        (f: { itemId: string; x: number; y: number; rotation: number }) =>
          f.itemId === "crystal_orb" && f.x === 6 && f.y === 5 && f.rotation === 90
      )
    ).toBe(true);
    expect(detailData.isFriend).toBe(true);
    expect(demo.id).toBeGreaterThan(0);
    expect(minsu.id).toBeGreaterThan(0);

    // Nonexistent friend returns 404
    const missingRes = await friendDetailGet(
      new Request("http://localhost/api/friends/nobody?nickname=demo"),
      { params: Promise.resolve({ nickname: "nobody" }) }
    );
    expect(missingRes.status).toBe(404);
  });

  it("posts_guestbook_entry_ordered_newest_first", async () => {
    await createUserWithPet("demo", "루미", "study", "fox");
    const { pet: mocha } = await createUserWithPet(
      "jisu",
      "모카",
      "compat",
      "cat",
      "life"
    );
    const { pet: otherPet } = await createUserWithPet("other", "별이", "diet", "shiba");

    const p1 = await guestbookPost(
      createJsonRequest("http://localhost/api/friends/jisu/guestbook", {
        authorNickname: "demo",
        petId: mocha.id,
        content: "첫 번째 방명록!",
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(p1.status).toBe(201);

    const p2 = await guestbookPost(
      createJsonRequest("http://localhost/api/friends/jisu/guestbook", {
        authorNickname: "demo",
        content: "두 번째 방명록!",
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(p2.status).toBe(201);

    const p3 = await guestbookPost(
      createJsonRequest("http://localhost/api/friends/jisu/guestbook", {
        authorNickname: "minsu",
        content: "세 번째 방명록!",
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(p3.status).toBe(201);

    // Invalid empty content -> 400
    const badEmpty = await guestbookPost(
      createJsonRequest("http://localhost/api/friends/jisu/guestbook", {
        authorNickname: "demo",
        content: "   ",
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(badEmpty.status).toBe(400);

    // Foreign petId -> 404
    const foreignPet = await guestbookPost(
      createJsonRequest("http://localhost/api/friends/jisu/guestbook", {
        authorNickname: "demo",
        petId: otherPet.id,
        content: "남의 펫 ID",
      }),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(foreignPet.status).toBe(404);

    // Read guestbook ordered newest first
    const listRes = await guestbookGet(
      new Request("http://localhost/api/friends/jisu/guestbook"),
      { params: Promise.resolve({ nickname: "jisu" }) }
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.ok).toBe(true);
    expect(listJson.entries.map((e: { content: string }) => e.content)).toEqual([
      "세 번째 방명록!",
      "두 번째 방명록!",
      "첫 번째 방명록!",
    ]);
    expect(listJson.entries[2].petId).toBe(mocha.id);
    expect(listJson.entries[0].authorNickname).toBe("minsu");
  });
});
