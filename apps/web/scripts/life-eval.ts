/** HTTP replay against BE-1's isolated DEV_CLOCK server. Never targets the demo or resets a DB. */
import assert from "node:assert/strict";
import type { CommitmentDto, PetLifeStateDto } from "../src/lib/contracts";

const base = process.env.LIFE_EVAL_BASE_URL ?? "http://127.0.0.1:3615";
assert.equal(new URL(base).hostname, "127.0.0.1");
assert.equal(new URL(base).port, "3615", "replay may target only BE-1's isolated server");
const nickname = process.env.LIFE_EVAL_NICKNAME ?? "demo";
async function api(path: string, body?: object) {
  const response = await fetch(`${base}${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nickname, ...body }) } : undefined);
  const data = await response.json();
  assert(response.ok && data.ok, JSON.stringify(data));
  return data;
}
async function clock(date: string, hhmm: string) {
  const result = await api("/api/dev/clock", { at: `${date}T${hhmm}:00+09:00` });
  assert(result.enabled && result.overridden);
}
async function main() {
  await clock("2026-12-06", "08:00");
  const pets = (await api(`/api/pets?nickname=${nickname}`)).pets as { id: number; category: string }[];
  const petId = pets.find(p => p.category === "meal")!.id;
  const path = `/api/pets/${petId}`;
  const read = async (): Promise<CommitmentDto[]> => (await api(`${path}/commitments?nickname=${nickname}`)).commitments;
  assert.equal((await read()).length, 0, "use a fresh isolated seed for this replay");
  await api(`${path}/chat`, { message: "이번 주 점심 사진을 세 번 남기고 싶어" });
  const proposal = (await read())[0];
  assert.equal(proposal.status, "proposed");
  assert.equal(proposal.progress?.target, 3);
  await api(`${path}/commitments`, { commitmentId: proposal.id, action: "accept" });
  for (const [index, date] of ["2026-12-06", "2026-12-07", "2026-12-08"].entries()) {
    await clock(date, "08:00");
    let row = (await read()).find(c => c.id === proposal.id)!;
    assert.equal(row.progress?.done, index);
    assert.notEqual(row.status, "succeeded");
    await clock(date, "12:41");
    await api(`${path}/meal/logs`, { meal: { slot: "lunch", items: [{ code: "F08", portion: 1 }] } });
    row = (await read()).find(c => c.id === proposal.id)!;
    assert.equal(row.progress?.done, index + 1);
    assert.equal(row.status, index === 2 ? "succeeded" : "waiting");
    await clock(date, "13:40");
    let state: PetLifeStateDto | null = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      state = (await api(`${path}/life-state?nickname=${nickname}`)).state;
      if (state?.agenda?.some(a => a.commitmentId === proposal.id && a.done === (index === 2))) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(state?.energy, state?.needs?.energy);
    assert(state?.agenda?.some(a => a.commitmentId === proposal.id && a.done === (index === 2)));
    console.log(JSON.stringify({ date, commitmentId: row.id, status: row.status, progress: row.progress, evidence: row.evidence, energyConsistent: true }));
  }
  console.log("PASS: one commitment carried over three dev-clock days, verified by three real meal API saves");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
