import { describe, expect, it } from "vitest";
import {
  availableInDraft,
  commit,
  diffOps,
  draftFromRoom,
  HISTORY_LIMIT,
  initHistory,
  isDirty,
  moveItem,
  nearestEmptyTile,
  placeItem,
  redo,
  rotateItem,
  setTheme,
  storeItem,
  tileProblem,
  undo,
} from "@/components/room/decorModel";

const room = {
  id: 1,
  themeId: "theme_cozy_loft",
  furniture: [
    { id: 10, itemId: "desk_oak", x: 3, y: 3, rotation: 0 },
    { id: 11, itemId: "lamp_star", x: 0, y: 0, rotation: 90 },
  ],
};

describe("decor draft", () => {
  it("starts clean and reports overlap / out-of-room problems", () => {
    const d = draftFromRoom(room);
    expect(isDirty(d, d)).toBe(false);
    expect(tileProblem(d, 3, 3)).toBe("다른 가구와 겹쳐요");
    expect(tileProblem(d, 3, 3, "p10")).toBeNull();
    expect(tileProblem(d, 8, 0)).toBe("방 밖이에요");
  });

  it("new items appear on the free tile nearest the center", () => {
    const d = draftFromRoom(room);
    const t = nearestEmptyTile(d);
    expect(t).not.toBeNull();
    expect(tileProblem(d, t!.x, t!.y)).toBeNull();
    expect(Math.abs(t!.x - 3.5) + Math.abs(t!.y - 3.5)).toBeLessThanOrEqual(2);
  });

  it("diff orders ops remove → place → rotate → set_theme", () => {
    const o = draftFromRoom(room);
    let d = storeItem(o, "p11");
    d = moveItem(d, "p10", 5, 5);
    d = placeItem(d, "plant_pot", 1, 6, 0, "n1");
    d = setTheme(d, "theme_observatory");
    const ops = diffOps(o, d);
    expect(ops.map((op) => op.action)).toEqual(["remove", "remove", "place", "place", "set_theme"]);
    expect(ops[2]).toMatchObject({ action: "place", itemId: "desk_oak", x: 5, y: 5 });
  });

  it("rotation alone becomes a rotate op", () => {
    const o = draftFromRoom(room);
    expect(diffOps(o, rotateItem(o, "p10"))).toEqual([{ action: "rotate", placementId: 10, rotation: 90 }]);
    expect(diffOps(o, rotateItem(o, "p11"))).toEqual([{ action: "rotate", placementId: 11, rotation: 180 }]);
  });

  it("undo / redo cover place, rotate, store and theme", () => {
    const o = draftFromRoom(room);
    let h = initHistory(o);
    h = commit(h, placeItem(h.present, "plant_pot", 1, 6, 0, "n1"));
    h = commit(h, rotateItem(h.present, "p10"));
    h = commit(h, storeItem(h.present, "p11"));
    h = commit(h, setTheme(h.present, "theme_study"));
    expect(diffOps(o, h.present)).toHaveLength(4);
    for (let i = 0; i < 4; i += 1) h = undo(h);
    expect(isDirty(o, h.present)).toBe(false);
    h = redo(redo(h));
    expect(h.present.items.find((i) => i.key === "p10")?.rotation).toBe(90);
    expect(h.future).toHaveLength(2);
  });

  it("history keeps at most 30 snapshots", () => {
    let h = initHistory(draftFromRoom(room));
    for (let i = 0; i < 40; i += 1) h = commit(h, rotateItem(h.present, "p10"));
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });

  it("drawer stock follows the draft", () => {
    const o = draftFromRoom(room);
    const d = placeItem(storeItem(o, "p10"), "plant_pot", 1, 6, 0, "n1");
    expect(availableInDraft("desk_oak", 0, o, d)).toBe(1);
    expect(availableInDraft("plant_pot", 2, o, d)).toBe(1);
  });
});
