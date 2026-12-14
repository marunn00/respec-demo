import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPetHttpServer } from "../../../../packages/pet-workframe/src/index.mjs";
import { createAnimalPetService } from "./service.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_DIR = join(HERE, "../../web");
const WORKFRAME_SRC_DIR = join(HERE, "../../../../packages/pet-workframe/src");

export function createAnimalPetServer(options = {}) {
  const service = options.service ?? createAnimalPetService(options);

  const routes = [
    { method: "GET", pattern: "/api/v1/health", handler: () => service.getHealth() },
    { method: "GET", pattern: "/api/v1/state", handler: () => ({ ok: true, ...service.getState() }) },
    { method: "POST", pattern: "/api/v1/pet", handler: ({ body, idemKey }) => service.onboardPet(body, idemKey) },
    { method: "PATCH", pattern: "/api/v1/pet", handler: ({ body, idemKey }) => service.updatePetProfile(body, idemKey) },
    { method: "POST", pattern: "/api/v1/care", maxBodyBytes: 2_000_000, handler: ({ body, idemKey }) => service.recordCare(body, idemKey) },
    { method: "POST", pattern: "/api/v1/chat", handler: ({ body, idemKey }) => service.handleChat(body, idemKey) },
    { method: "POST", pattern: "/api/v1/routines/accept", handler: ({ body, idemKey }) => service.acceptTrainingRoutine(body, idemKey) },
    {
      method: "POST",
      pattern: /^\/api\/v1\/routines\/(?<id>[^/]+)\/complete$/,
      maxBodyBytes: 2_000_000,
      handler: ({ params, body, idemKey }) => service.completeTrainingRoutine(params.id, body, idemKey),
    },
    {
      method: "GET",
      pattern: "/api/v1/toxicity/check",
      handler: ({ url }) => ({
        ok: true,
        ...service.checkToxicity(url.searchParams.get("q") ?? "", url.searchParams.get("species")),
      }),
    },
    {
      method: "POST",
      pattern: "/api/v1/feeding/calc",
      handler: ({ body }) => ({ ok: true, ...service.calcFeeding(body) }),
    },
    {
      method: "GET",
      pattern: "/api/v1/walk-safety",
      handler: async ({ url }) => ({
        ok: true,
        ...(await service.getWalkSafety({
          region: url.searchParams.get("region") || undefined,
          brachycephalic: url.searchParams.get("brachycephalic") || undefined,
          tempC: url.searchParams.get("tempC") ?? undefined,
          precipMm: url.searchParams.get("precipMm") ?? undefined,
        })),
      }),
    },
    { method: "GET", pattern: "/api/v1/vet-summary", handler: () => ({ ok: true, ...service.getVetSummary() }) },
    {
      method: "GET",
      pattern: "/api/v1/calendar.ics",
      handler: () => ({
        rawText: service.getCalendarIcs(),
        contentType: "text/calendar; charset=utf-8",
        headers: { "Content-Disposition": 'attachment; filename="animal-pet-care.ics"' },
      }),
    },
    { method: "GET", pattern: "/api/v1/tuning", handler: () => ({ ok: true, tuning: service.getTuning() }) },
    { method: "PATCH", pattern: "/api/v1/tuning", handler: ({ body }) => ({ ok: true, ...service.updateTuning(body) }) },
    {
      method: "POST",
      pattern: "/api/v1/llm/config",
      handler: ({ body }) => ({ ok: true, config: service.llm.configure(body) }),
    },
    { method: "POST", pattern: "/api/v1/dev/clock", handler: ({ body }) => service.setDevClock(body) },
    { method: "POST", pattern: "/api/v1/reset", handler: () => service.resetAll() },
  ];

  const httpApp = createPetHttpServer({
    staticDir: WEB_DIR,
    sharedClientDir: WORKFRAME_SRC_DIR,
    getRevision: () => service.store.getRevision(),
    routes,
  });

  return {
    service,
    csrfToken: httpApp.csrfToken,
    listen: (port, host) => httpApp.listen(port, host),
    async close() {
      await httpApp.close();
      service.close();
    },
  };
}
