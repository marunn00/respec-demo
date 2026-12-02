import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  composeLumiFrame,
  GRID_SIZE,
  LUMI_MODE_META,
  type CharacterMode,
  type FacingDirection,
  type FormStage,
} from "../src";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../preview");
fs.mkdirSync(outDir, { recursive: true });

const MODES: CharacterMode[] = ["pet_care", "health_watch", "training", "study_focus"];
const DIRS: FacingDirection[] = ["front", "right", "back", "left"];

const cards: Array<{
  title: string;
  subtitle: string;
  rgbaBase64: string;
}> = [];

for (const formStage of [1, 2, 3] as FormStage[]) {
  for (const mode of MODES) {
    const buf = composeLumiFrame(
      { mode, formStage, rarity: formStage === 3 ? "shiny" : "common" },
      LUMI_MODE_META[mode].defaultAnim,
      0,
      "front"
    );
    cards.push({
      title: `Lumi Form ${formStage} · ${LUMI_MODE_META[mode].labelKo}`,
      subtitle: LUMI_MODE_META[mode].propSummaryKo,
      rgbaBase64: Buffer.from(buf).toString("base64"),
    });
  }
}

for (const facing of DIRS) {
  const buf = composeLumiFrame(
    { mode: "study_focus", formStage: 3, rarity: "shiny" },
    "walk",
    1,
    facing
  );
  cards.push({
    title: `Lumi Form III (shiny) · ${facing}`,
    subtitle: "4방향 64×64 픽셀 무결성 확인",
    rgbaBase64: Buffer.from(buf).toString("base64"),
  });
}

const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <title>re:spec v2 통합 캐릭터 루미(Lumi) 64×64 프리뷰</title>
  <style>
    body { margin: 0; padding: 28px; background: #141624; color: #eef2ff; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p.meta { color: #9aa3c7; margin: 0 0 22px; font-size: 13px; }
    .grid { display: grid; grid-template-columns: repeat(4, minmax(180px, 1fr)); gap: 16px; }
    .card { background: #1d2136; border: 1px solid #303759; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; align-items: center; }
    canvas { width: 160px; height: 160px; image-rendering: pixelated; background: #111320; border-radius: 8px; border: 1px solid #2b314d; }
    .t { margin-top: 10px; font-size: 13px; font-weight: 600; text-align: center; }
    .s { margin-top: 4px; font-size: 11px; color: #9aa3c7; text-align: center; line-height: 1.4; }
  </style>
</head>
<body>
  <h1>re:spec v2 통합 단일 캐릭터 「루미(Lumi)」 64×64 픽셀 모드 오버레이 프리뷰</h1>
  <p class="meta">단일 캐릭터 × Form 3단계 × 4대 모드 소품 오버레이(반려일상·건강관찰·훈련코치·학습집중) + Form III 4방향</p>
  <div class="grid" id="grid"></div>
  <script>
    const cards = ${JSON.stringify(cards)};
    const grid = document.getElementById("grid");
    for (const c of cards) {
      const div = document.createElement("div");
      div.className = "card";
      const canvas = document.createElement("canvas");
      canvas.width = ${GRID_SIZE};
      canvas.height = ${GRID_SIZE};
      const ctx = canvas.getContext("2d");
      const bin = atob(c.rgbaBase64);
      const bytes = new Uint8ClampedArray(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      ctx.putImageData(new ImageData(bytes, ${GRID_SIZE}, ${GRID_SIZE}), 0, 0);
      div.appendChild(canvas);
      const t = document.createElement("div");
      t.className = "t";
      t.textContent = c.title;
      const s = document.createElement("div");
      s.className = "s";
      s.textContent = c.subtitle;
      div.appendChild(t);
      div.appendChild(s);
      grid.appendChild(div);
    }
  </script>
</body>
</html>`;

const htmlPath = path.join(outDir, "lumi-preview.html");
fs.writeFileSync(htmlPath, html, "utf-8");
console.log(htmlPath);
