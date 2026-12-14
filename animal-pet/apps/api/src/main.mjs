import { homedir } from "node:os";
import { join } from "node:path";
import { createAnimalPetServer } from "./server.mjs";

const port = Number(process.env.ANIMAL_PET_PORT ?? 8788);
const devMode = process.env.ANIMAL_PET_DEV === "1";
const dbPath =
  process.env.ANIMAL_PET_DB ??
  join(homedir(), "Library", "Application Support", "respec-animal-pet", "animal-pet.sqlite");

const app = createAnimalPetServer({ dbPath, devMode });
const info = await app.listen(port, "127.0.0.1");
console.log(`re:spec 반려동물 케어 펫 실행 중: ${info.url} (DB: ${dbPath})`);

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    await app.close();
    process.exit(0);
  });
}
