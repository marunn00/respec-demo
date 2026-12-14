import { WORKFRAME_TUNING, fetchJsonWithTimeout } from "../../../../packages/pet-workframe/src/index.mjs";
import { PLAN_TUNING } from "../../../packages/pet-domain/src/tuning.mjs";

async function probe(url, options) {
  try {
    const data = await fetchJsonWithTimeout(url, options);
    return { ok: true, data };
  } catch {
    return { ok: false, data: null };
  }
}

export async function probeLocalConnectors({
  fetchImpl = globalThis.fetch,
  timeoutMs = PLAN_TUNING.PROBE_TIMEOUT_MS,
} = {}) {
  const bound = Math.min(timeoutMs, WORKFRAME_TUNING.LOCAL_PROBE_TIMEOUT_MS, PLAN_TUNING.PROBE_TIMEOUT_MS);
  const [activity, anki] = await Promise.all([
    probe("http://127.0.0.1:5600/api/0/info", { timeoutMs: bound, allowLoopback: true, fetchImpl }),
    probe("http://127.0.0.1:8765", {
      timeoutMs: bound,
      allowLoopback: true,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: { action: "version", version: 6 },
      fetchImpl,
    }),
  ]);
  return {
    activityWatch: activity.ok ? { available: true, source: "activitywatch" } : { available: false, source: "activitywatch" },
    anki: anki.ok ? { available: true, source: "anki" } : { available: false, source: "anki" },
  };
}

export async function probeNeis({ fetchImpl = globalThis.fetch, timeoutMs = WORKFRAME_TUNING.CONNECTOR_TIMEOUT_MS, key = process.env.PLAN_PET_NEIS_KEY, officeCode = "", schoolCode = "" } = {}) {
  if (!key) return { available: false, source: "offline" };
  const url = `https://open.neis.go.kr/hub/SchoolSchedule?KEY=${encodeURIComponent(key)}&Type=json&ATPT_OFCDC_SC_CODE=${encodeURIComponent(officeCode)}&SD_SCHUL_CODE=${encodeURIComponent(schoolCode)}&pSize=5`;
  const result = await probe(url, { timeoutMs, allowLoopback: false, fetchImpl });
  if (!result.ok) return { available: false, source: "offline" };
  return { available: true, source: "neis" };
}
