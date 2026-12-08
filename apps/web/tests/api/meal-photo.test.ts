import http from "node:http";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resetDb, createJsonRequest } from "../helpers/db";

import { POST as enterPost } from "@/app/api/users/enter/route";
import { POST as petsPost } from "@/app/api/pets/route";
import { POST as recognizePost } from "@/app/api/pets/[id]/meal/recognize/route";
import { GET as visionCheckGet } from "@/app/api/pets/[id]/meal/vision-check/route";

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

/** JPEG 시그니처만 있는 가짜 사진 (업로드 검증은 매직 바이트로 한다). */
const FAKE_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(64).fill(0)]);

function photoRequest(petId: number, nickname: string, bytes: Uint8Array<ArrayBuffer>, text?: string) {
  const form = new FormData();
  form.append("nickname", nickname);
  if (text) form.append("text", text);
  form.append("photo", new File([bytes], "meal.jpg", { type: "image/jpeg" }));
  return new Request(`http://localhost/api/pets/${petId}/meal/recognize`, { method: "POST", body: form });
}

/** 가짜 Ollama /api/chat: 받은 요청을 기록하고 지정한 JSON을 돌려준다. */
async function startMockOllama(reply: unknown) {
  const seen: Array<{ model: string; images: unknown; format: unknown }> = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      const user = body.messages?.find((m: { role: string }) => m.role === "user");
      seen.push({ model: body.model, images: user?.images, format: body.format });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: { content: JSON.stringify(reply) } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}`, seen, close: () => new Promise<void>((r) => server.close(() => r())) };
}

async function makeMealPet(nickname: string) {
  await enterPost(createJsonRequest("http://localhost/api/users/enter", { nickname, birthYear: 2000 }));
  const res = await petsPost(
    createJsonRequest("http://localhost/api/pets", { nickname, track: "goal", category: "meal", name: "모찌", species: "shiba" })
  );
  return (await res.json()).pet.id as number;
}

const ENV_KEYS = ["LLM_API_KEY", "OLLAMA_URL", "OLLAMA_MODEL", "MEAL_VISION_MODEL", "MEAL_VISION_SPARK_MODEL"];
const prevEnv: Record<string, string | undefined> = {};

describe("meal photo recognition (local vision model)", () => {
  beforeEach(async () => {
    await resetDb();
    for (const k of ENV_KEYS) prevEnv[k] = process.env[k];
    process.env.LLM_API_KEY = "";
    delete process.env.OLLAMA_MODEL;
    delete process.env.MEAL_VISION_MODEL;
    delete process.env.MEAL_VISION_SPARK_MODEL;
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("sends the photo to Ollama gemma4:e4b as an image and returns a draft marked for confirmation", async () => {
    const ollama = await startMockOllama({
      slot: null,
      items: [
        { code: "F01", portion: 1, sure: true },
        { code: "F99", portion: 1, sure: true }, // 목록 밖 코드는 버린다
      ],
      unmatched: ["깍두기"],
    });
    process.env.OLLAMA_URL = ollama.url;
    try {
      const petId = await makeMealPet("cam");
      const res = await recognizePost(photoRequest(petId, "cam", FAKE_JPEG, "점심"), ctx(petId));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.fromPhoto).toBe(true);
      expect(body.draft.visionSource).toBe("ollama-vision");
      expect(body.draft.slot).toBe("lunch");
      expect(body.draft.items.map((i: { code: string }) => i.code)).toEqual(["F01"]);
      expect(body.draft.items.every((i: { sure: boolean }) => i.sure === false)).toBe(true);
      expect(body.draft.unmatched).toEqual(["깍두기"]);

      expect(ollama.seen).toHaveLength(1);
      expect(ollama.seen[0].model).toBe("gemma4:e4b");
      expect(Array.isArray(ollama.seen[0].images)).toBe(true);
      expect((ollama.seen[0].images as string[])[0]).toBe(Buffer.from(FAKE_JPEG).toString("base64"));
      expect(ollama.seen[0].format).toBeTruthy();
    } finally {
      await ollama.close();
    }
  });

  it("MEAL_VISION_MODEL overrides the model name", async () => {
    const ollama = await startMockOllama({ slot: null, items: [], unmatched: [] });
    process.env.OLLAMA_URL = ollama.url;
    process.env.MEAL_VISION_MODEL = "qwen2.5vl:7b";
    try {
      const petId = await makeMealPet("cam2");
      await recognizePost(photoRequest(petId, "cam2", FAKE_JPEG), ctx(petId));
      expect(ollama.seen[0].model).toBe("qwen2.5vl:7b");
    } finally {
      await ollama.close();
    }
  });

  it("does not guess when the vision model is unreachable", async () => {
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
    const petId = await makeMealPet("cam3");
    const res = await recognizePost(photoRequest(petId, "cam3", FAKE_JPEG), ctx(petId));
    const { draft } = await res.json();
    expect(draft.visionSource).toBe("none");
    expect(draft.visionError).toBe("ollama_unreachable");
    expect(draft.items).toEqual([]);
  });

  it("tells when the model is not installed", async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: 'model "gemma4:e4b" not found, try pulling it first' }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    process.env.OLLAMA_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const petId = await makeMealPet("cam5");
      const { draft } = await (await recognizePost(photoRequest(petId, "cam5", FAKE_JPEG), ctx(petId))).json();
      expect(draft.visionError).toBe("model_missing");
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });

  it("vision-check reports reachability, install and image support", async () => {
    const make = (caps: string[] | null, installed = true) =>
      http.createServer((req, res) => {
        res.writeHead(req.url === "/api/show" && !installed ? 404 : 200, { "Content-Type": "application/json" });
        if (req.url === "/api/version") res.end(JSON.stringify({ version: "0.31.0" }));
        else res.end(JSON.stringify(installed ? { capabilities: caps } : { error: "not found" }));
      });
    const run = async (server: http.Server, nick: string) => {
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
      process.env.OLLAMA_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      try {
        const petId = await makeMealPet(nick);
        const res = await visionCheckGet(new Request(`http://localhost/api/pets/${petId}/meal/vision-check?nickname=${nick}`), ctx(petId));
        return (await res.json()).check;
      } finally {
        await new Promise<void>((r) => server.close(() => r()));
      }
    };
    const good = await run(make(["completion", "vision"]), "vc1");
    expect(good).toMatchObject({ ok: true, reachable: true, version: "0.31.0", installed: true, vision: true });
    const old = await run(make(["completion"]), "vc2");
    expect(old).toMatchObject({ ok: false, vision: false, error: "no_vision" });
    const missing = await run(make(null, false), "vc3");
    expect(missing).toMatchObject({ ok: false, installed: false, error: "model_missing" });
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
    const petId = await makeMealPet("vc4");
    const down = (await (await visionCheckGet(new Request(`http://localhost/api/pets/${petId}/meal/vision-check?nickname=vc4`), ctx(petId))).json()).check;
    expect(down).toMatchObject({ ok: false, reachable: false, error: "ollama_unreachable" });
  });

  it("rejects files that are not images", async () => {
    process.env.OLLAMA_URL = "http://127.0.0.1:1";
    const petId = await makeMealPet("cam4");
    const res = await recognizePost(photoRequest(petId, "cam4", new Uint8Array(new TextEncoder().encode("not an image at all"))), ctx(petId));
    expect(res.status).toBe(400);
  });
});
