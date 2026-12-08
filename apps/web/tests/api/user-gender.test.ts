import { beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { seedDatabase } from "../../prisma/seed";
import { GET as readingGet } from "@/app/api/pets/[id]/life/reading/route";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { GET as meGet, PATCH as mePatch } from "@/app/api/users/me/route";

function patchReq(body: unknown) {
  return new Request("http://localhost/api/users/me", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("user gender for 대운", () => {
  beforeEach(async () => {
    await resetDb();
    await seedDatabase();
  });

  it("enter + PATCH /users/me store gender; daewoon falls back to it", async () => {
    const created = await enterPost(
      createJsonRequest("http://localhost/api/users/enter", { nickname: "gtest", birthYear: 2000, gender: "female" })
    );
    expect(created.status).toBe(200);
    expect((await created.json()).user.gender).toBe("female");
    const bad = await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "gtest", gender: "x" }));
    expect(bad.status).toBe(400);
    // entering again without gender keeps it
    const again = await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "gtest" }));
    expect((await again.json()).user.gender).toBe("female");

    const demo = await prisma.user.findUniqueOrThrow({ where: { nickname: "demo" } });
    const pet = await prisma.pet.findFirstOrThrow({ where: { userId: demo.id, track: "life" } });
    const ctx = { params: Promise.resolve({ id: String(pet.id) }) };
    const url = (q = "") => new Request(`http://localhost/api/pets/${pet.id}/life/reading?nickname=demo&kind=daewoon${q}`);

    expect((await readingGet(url(), ctx)).status).toBe(400);

    const patched = await mePatch(patchReq({ nickname: "demo", gender: "male" }));
    expect(patched.status).toBe(200);
    expect((await patched.json()).user.gender).toBe("male");
    const me = await (await meGet(new Request("http://localhost/api/users/me?nickname=demo"))).json();
    expect(me.user.gender).toBe("male");

    const dw = await readingGet(url(), { params: Promise.resolve({ id: String(pet.id) }) });
    expect(dw.status).toBe(200);
    expect((await dw.json()).view.daewoon.gender).toBe("M");
    const dwF = await readingGet(url("&gender=F"), { params: Promise.resolve({ id: String(pet.id) }) });
    expect((await dwF.json()).view.daewoon.gender).toBe("F");

    expect((await mePatch(patchReq({ nickname: "demo", gender: "robot" }))).status).toBe(400);
    const cleared = await mePatch(patchReq({ nickname: "demo", gender: null }));
    expect((await cleared.json()).user.gender).toBeNull();
  });
});
