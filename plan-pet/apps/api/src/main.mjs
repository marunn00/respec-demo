import os from "node:os";
import { join } from "node:path";
import { createPlanApp } from "./server.mjs";

function defaultDbPath() {
  if (process.env.PLAN_PET_DB) return process.env.PLAN_PET_DB;
  const home = os.homedir();
  if (process.platform === "darwin") return join(home, "Library", "Application Support", "respec-plan-pet", "plan.sqlite");
  if (process.platform === "win32") return join(process.env.APPDATA || join(home, "AppData", "Roaming"), "respec-plan-pet", "plan.sqlite");
  return join(process.env.XDG_DATA_HOME || join(home, ".local", "share"), "respec-plan-pet", "plan.sqlite");
}

const port = Number(process.env.PLAN_PET_PORT ?? 8789);
const app = createPlanApp({
  dbPath: defaultDbPath(),
  dev: process.env.PLAN_PET_DEV === "1",
});
const info = await app.listen(port, "127.0.0.1");
console.log(`일정 학습 펫 ${info.url}`);

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await app.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
