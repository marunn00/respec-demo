import { beforeEach, describe, expect, it } from "vitest";
import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as roomPost } from "@/app/api/pets/[id]/room/route";

const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

async function setup() {
  const enter = await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname: "decor", birthYear: 1998 }));
  const { user } = await enter.json();
  const res = await petsPost(
    createJsonRequest("http://localhost/api/pets", { nickname: "decor", track: "goal", category: "study", name: "루미", species: "fox" })
  );
  const { pet } = await res.json();
  await prisma.inventoryItem.upsert({
    where: { userId_itemId: { userId: user.id, itemId: "lamp_desk" } },
    create: { userId: user.id, itemId: "lamp_desk", type: "furniture", quantity: 5 },
    update: { quantity: 5 },
  });
  return { user, pet };
}

describe("room batch (UX §12-2)", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("applies all ops in one transaction and returns { room, pet }", async () => {
    const { pet } = await setup();
    const before = await prisma.placedFurniture.count();
    const res = await roomPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/room`, {
        nickname: "decor",
        action: "batch",
        ops: [
          { action: "place", itemId: "lamp_desk", x: 0, y: 7, rotation: 0 },
          { action: "place", itemId: "lamp_desk", x: 7, y: 7, rotation: 90 },
        ],
      }),
      params(pet.id)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.room).toBeTruthy();
    expect(body.pet.id).toBe(pet.id);
    expect(await prisma.placedFurniture.count()).toBe(before + 2);
  });

  it("is all-or-nothing: a failing op rolls back earlier ops", async () => {
    const { pet } = await setup();
    const before = await prisma.placedFurniture.count();
    const res = await roomPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/room`, {
        nickname: "decor",
        action: "batch",
        ops: [
          { action: "place", itemId: "lamp_desk", x: 0, y: 7, rotation: 0 },
          { action: "place", itemId: "lamp_desk", x: 0, y: 7, rotation: 0 }, // same tile → fails
        ],
      }),
      params(pet.id)
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.placedFurniture.count()).toBe(before);
  });

  it("rejects empty or nested batches", async () => {
    const { pet } = await setup();
    const empty = await roomPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/room`, { nickname: "decor", action: "batch", ops: [] }),
      params(pet.id)
    );
    expect(empty.status).toBe(400);
    const nested = await roomPost(
      createJsonRequest(`http://localhost/api/pets/${pet.id}/room`, {
        nickname: "decor",
        action: "batch",
        ops: [{ action: "batch", ops: [] }],
      }),
      params(pet.id)
    );
    expect(nested.status).toBe(400);
  });
});
