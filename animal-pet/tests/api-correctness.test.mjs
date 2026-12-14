import test from "node:test";
import assert from "node:assert/strict";
import { createAnimalPetServer } from "../apps/api/src/server.mjs";
import { VirtualClock, createLinearizableClient } from "../../packages/pet-workframe/src/index.mjs";

async function startTestApp(opts = {}) {
  const clock = opts.clock ?? new VirtualClock({ baseMs: Date.parse("2026-12-15T09:00:00+09:00") });
  const app = createAnimalPetServer({ dbPath: ":memory:", clock, devMode: true, ...opts });
  const { url } = await app.listen(0);
  const boot = await fetch(`${url}/api/v1/bootstrap`).then((r) => r.json());
  const headers = (idem) => ({
    "Content-Type": "application/json",
    "x-respec-token": boot.token,
    ...(idem ? { "Idempotency-Key": idem } : {}),
  });
  return { app, clock, url, token: boot.token, headers };
}

test("API E2E + UI Serving + Security + Emergency 0P + Health-No-Routine + Training Accept", async () => {
  const hungFetch = (_u, { signal }) =>
    new Promise((_, reject) => {
      signal.addEventListener("abort", () => {
        const e = new Error("Aborted");
        e.name = "AbortError";
        reject(e);
      });
    });

  const { app, clock, url, headers } = await startTestApp({
    fetchImpl: hungFetch,
    lookup: async () => [{ address: "93.184.216.34", family: 4 }],
  });

  try {
    // Web UI and health serve HTTP 200
    const htmlRes = await fetch(`${url}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes("re:spec 반려동물 케어 펫"));

    const healthRes = await fetch(`${url}/api/v1/health`);
    assert.equal(healthRes.status, 200);

    // CSRF rejection on POST without token
    const unauth = await fetch(`${url}/api/v1/pet`, { method: "POST", body: "{}" });
    assert.equal(unauth.status, 403);

    // 1. Onboard cat
    const onboard = await fetch(`${url}/api/v1/pet`, {
      method: "POST",
      headers: headers("onb-1"),
      body: JSON.stringify({
        species: "cat",
        name: "모찌",
        ageStage: "adult",
        sizeOrCoat: "short",
        weightKg: 4.5,
        neutered: true,
        region: "서울 강남구",
      }),
    }).then((r) => r.json());
    assert.equal(onboard.ok, true);
    assert.equal(onboard.state.pet.name, "모찌");

    // 2. Liveness: shrink connector timeout to 60ms, trigger RED emergency with hung OSM fetch -> settles fast with map fallback & 0P!
    await fetch(`${url}/api/v1/tuning`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ CONNECTOR_TIMEOUT_MS: 60 }),
    });
    const t0 = Date.now();
    const emg = await fetch(`${url}/api/v1/chat`, {
      method: "POST",
      headers: headers("emg-1"),
      body: JSON.stringify({ text: "모찌가 화장실을 계속 들락거리는데 소변을 못 싸요" }),
    }).then((r) => r.json());
    assert.ok(Date.now() - t0 < 1000, "hung OSM connector must abort fast for Liveness");
    assert.equal(emg.triage.emergency, true);
    assert.equal(emg.reward.points, 0);
    assert.equal(emg.recommendedTraining, null);
    assert.equal(emg.nearbyClinics.source, "offline_fallback");
    assert.ok(emg.nearbyClinics.mapLinks.naverMap.includes("24%EC%8B%9C"));

    // 3. Non-emergency yellow health inquiry -> observation reward, ZERO routines added
    const yel = await fetch(`${url}/api/v1/chat`, {
      method: "POST",
      headers: headers("yel-1"),
      body: JSON.stringify({ text: "어제부터 밥을 거의 안 먹고 기운이 없어요" }),
    }).then((r) => r.json());
    assert.equal(yel.triage.triage, "yellow");
    assert.equal(yel.reward.granted, true);
    assert.equal(yel.recommendedTraining, null);
    assert.equal(yel.state.routines.length, 0);

    // 4. Behavior inquiry recommends training card, does NOT auto-add until user clicks accept
    const beh = await fetch(`${url}/api/v1/chat`, {
      method: "POST",
      headers: headers("beh-1"),
      body: JSON.stringify({ text: "모찌가 새벽마다 갑자기 우다다를 해서 잠을 깨워요 왜 그래요?" }),
    }).then((r) => r.json());
    assert.equal(beh.recommendedTraining.id, "train_cat_zoomies");
    assert.equal(beh.state.routines.length, 0);

    // Explicit accept adds routine + 5P
    const acc = await fetch(`${url}/api/v1/routines/accept`, {
      method: "POST",
      headers: headers("acc-1"),
      body: JSON.stringify({ cardId: "train_cat_zoomies", source: "user_accept" }),
    }).then((r) => r.json());
    assert.equal(acc.ok, true);
    assert.equal(acc.state.routines.length, 1);

    // Advance virtual clock 2 minutes, complete training
    clock.advanceMs(120_000);
    const done = await fetch(`${url}/api/v1/routines/${acc.routineId}/complete`, {
      method: "POST",
      headers: headers("done-1"),
      body: JSON.stringify({ note: "10분 낚싯대 놀이 후 밥 먹고 푹 잤어요! 너무 신기해요." }),
    }).then((r) => r.json());
    assert.equal(done.ok, true);
    assert.equal(done.reward.granted, true);

    // 5. Vet summary & .ics export
    const sum = await fetch(`${url}/api/v1/vet-summary`).then((r) => r.json());
    assert.equal(sum.nonDiagnostic, true);
    assert.ok(sum.timeline.length >= 2);
    const icsRes = await fetch(`${url}/api/v1/calendar.ics`);
    assert.equal(icsRes.status, 200);
    assert.ok((await icsRes.text()).includes("BEGIN:VCALENDAR"));
  } finally {
    await app.close();
  }
});

test("Linearizability & Deadlock Freedom: concurrent idempotent & opposing mutations maintain monotonic total order", async () => {
  const { app, url, headers } = await startTestApp();
  try {
    await fetch(`${url}/api/v1/pet`, {
      method: "POST",
      headers: headers("onb-conc"),
      body: JSON.stringify({ species: "dog", name: "보리", ageStage: "adult", sizeOrCoat: "small" }),
    });

    // 10 concurrent identical care requests with SAME Idempotency-Key -> single grant, identical revision
    const dupReqs = Array.from({ length: 10 }, () =>
      fetch(`${url}/api/v1/care`, {
        method: "POST",
        headers: headers("same-walk-key"),
        body: JSON.stringify({ kind: "walk", note: "" }),
      }).then((r) => r.json()),
    );
    const dupResults = await Promise.all(dupReqs);
    const revs = new Set(dupResults.map((r) => r.revision));
    assert.equal(revs.size, 1, "idempotent concurrent replay must produce one single revision");
    assert.equal(dupResults[0].state.wallet.points, 15, "must grant +15P exactly once");

    // Same key with different payload -> 422
    const drift = await fetch(`${url}/api/v1/care`, {
      method: "POST",
      headers: headers("same-walk-key"),
      body: JSON.stringify({ kind: "meal", note: "다른 내용" }),
    });
    assert.equal(drift.status, 422);

    // 12 concurrent distinct mutations (care + profile + chat) -> zero deadlocks, strictly valid final ledger
    const mixed = await Promise.all([
      ...Array.from({ length: 4 }, (_, i) =>
        fetch(`${url}/api/v1/care`, {
          method: "POST",
          headers: headers(`care-mix-${i}`),
          body: JSON.stringify({ kind: i % 2 === 0 ? "meal" : "bowel", note: "" }),
        }).then((r) => r.json()),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        fetch(`${url}/api/v1/pet`, {
          method: "PATCH",
          headers: headers(`prof-mix-${i}`),
          body: JSON.stringify({ weightKg: 5 + i }),
        }).then((r) => r.json()),
      ),
      ...Array.from({ length: 4 }, (_, i) =>
        fetch(`${url}/api/v1/chat`, {
          method: "POST",
          headers: headers(`chat-mix-${i}`),
          body: JSON.stringify({ text: `산책할 때 왜 자꾸 냄새를 오래 맡나요 질문 ${i + 1}` }),
        }).then((r) => r.json()),
      ),
    ]);
    assert.equal(mixed.every((m) => m.ok), true);
    const finalState = await fetch(`${url}/api/v1/state`).then((r) => r.json());
    // Care daily cap is 3 -> even with 5 total care logs (1 + 4), only 3 rewarded = 45P for care
    const careGrants = app.service.store.db
      .prepare("SELECT COUNT(*) AS cnt FROM reward_ledger WHERE kind = 'care'")
      .get().cnt;
    assert.equal(careGrants, 3, "daily cap must hold strictly under concurrent writes");

    // Verify client reconciler drops stale older revision
    const client = createLinearizableClient({
      initialState: finalState,
      initialRevision: finalState.revision,
    });
    const stale = client.applyServerSnapshot({ wallet: { points: 0 } }, finalState.revision - 1);
    assert.equal(stale.applied, false);
  } finally {
    await app.close();
  }
});
