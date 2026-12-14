import { resolve } from "node:path";
import { createPetHttpServer } from "../../../../packages/pet-workframe/src/index.mjs";
import { createPlanService } from "./service.mjs";

export function createPlanApp({
  dbPath = ":memory:",
  clock,
  fetchImpl,
  dev = process.env.PLAN_PET_DEV === "1",
  llmTimeoutMs,
  probeTimeoutMs,
} = {}) {
  const service = createPlanService({ dbPath, clock, fetchImpl, llmTimeoutMs, probeTimeoutMs, dev });
  const webDir = resolve(service.root, "apps/web");
  const sharedDir = resolve(service.root, "../packages/pet-workframe/src");

  function pack(result) {
    if (result?.rawText !== undefined) return result;
    const statusCode = result?.statusCode ?? 200;
    const body = result?.body ?? result;
    const revision = result?.revision ?? service.getRevision();
    return { statusCode, body: { ...body, revision } };
  }

  const routes = [
    { method: "GET", pattern: "/api/v1/health", handler: async () => pack({ ok: true, service: "plan-pet" }) },
    { method: "GET", pattern: "/api/v1/state", handler: async () => pack({ ok: true, state: service.state() }) },
    { method: "POST", pattern: "/api/v1/profile", handler: async ({ body, idemKey }) => pack(await service.saveProfile(body, idemKey)) },
    { method: "POST", pattern: "/api/v1/capture", handler: async ({ body, idemKey }) => pack(await service.capture(body, idemKey)) },
    {
      method: "POST",
      pattern: /^\/api\/v1\/capture\/(?<id>\d+)\/approve$/,
      handler: async ({ params, idemKey }) => pack(await service.approveCapture(Number(params.id), idemKey)),
    },
    {
      method: "POST",
      pattern: /^\/api\/v1\/capture\/(?<id>\d+)\/dismiss$/,
      handler: async ({ params, idemKey }) => pack(await service.dismissCapture(Number(params.id), idemKey)),
    },
    { method: "POST", pattern: "/api/v1/blocks/generate", handler: async ({ body, idemKey }) => pack(await service.generateBlocks(body, idemKey)) },
    {
      method: "POST",
      pattern: /^\/api\/v1\/blocks\/(?<id>\d+)\/start$/,
      handler: async ({ params, idemKey }) => pack(await service.startBlock(Number(params.id), idemKey)),
    },
    {
      method: "POST",
      pattern: /^\/api\/v1\/blocks\/(?<id>\d+)\/adjust$/,
      handler: async ({ params, body, idemKey }) => pack(await service.adjustBlock(Number(params.id), body, idemKey)),
    },
    {
      method: "POST",
      pattern: /^\/api\/v1\/blocks\/(?<id>\d+)\/complete$/,
      handler: async ({ params, body, idemKey }) => pack(await service.completeBlock(Number(params.id), body, idemKey)),
    },
    { method: "POST", pattern: "/api/v1/verify/shortcut", handler: async ({ body }) => pack(await service.shortcutEvent(body)) },
    { method: "POST", pattern: "/api/v1/verify/pdf-diff", handler: async ({ body }) => pack(await service.pdfDiff(body)) },
    { method: "GET", pattern: "/api/v1/connectors", handler: async () => pack({ ok: true, connectors: await service.refreshConnectors() }) },
    { method: "POST", pattern: "/api/v1/tutor", handler: async ({ body }) => pack(await service.tutor(body)) },
    { method: "GET", pattern: "/api/v1/meeting/busy-free", handler: async ({ url }) => pack(await service.busyFree(url.searchParams.get("date"))) },
    {
      method: "GET",
      pattern: "/api/v1/calendar.ics",
      handler: async () => ({ rawText: service.calendarIcs(), contentType: "text/calendar; charset=utf-8" }),
    },
    { method: "GET", pattern: "/api/v1/tuning", handler: async () => pack({ ok: true, tuning: service.state().tuning }) },
    { method: "POST", pattern: "/api/v1/tuning", handler: async ({ body }) => pack(service.updateTuning(body)) },
    { method: "GET", pattern: "/api/v1/llm/config", handler: async () => pack({ ok: true, llm: service.router.getConfig(), meter: service.router.meter.summary() }) },
    { method: "POST", pattern: "/api/v1/llm/config", handler: async ({ body }) => pack(service.configureLlm(body)) },
    {
      method: "POST",
      pattern: "/api/v1/dev/clock",
      handler: async ({ body }) => {
        if (!dev) return { statusCode: 404, body: { ok: false, code: "NOT_FOUND", message: "없는 경로야." } };
        return pack(service.devClock(body));
      },
    },
    { method: "POST", pattern: "/api/v1/reset", handler: async () => pack(await service.resetAll()) },
  ];

  const http = createPetHttpServer({
    staticDir: webDir,
    sharedClientDir: sharedDir,
    getRevision: () => service.getRevision(),
    routes,
  });

  return {
    server: http.server,
    csrfToken: http.csrfToken,
    service,
    listen: (port, host) => http.listen(port, host),
    async close() {
      await http.close();
      service.close();
    },
  };
}
