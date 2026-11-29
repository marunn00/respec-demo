import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const esbuild = require("esbuild");

const entryPoint = path.resolve(
  __dirname,
  "../../../packages/pixel-engine/src/index.ts"
);
const outFile = path.resolve(
  __dirname,
  "../renderer/vendor/pixel-engine.mjs"
);

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await esbuild.build({
  entryPoints: [entryPoint],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  outfile: outFile,
  sourcemap: false,
  logLevel: "silent",
});

console.log(
  `[bundle:pixels] Built ${path.relative(process.cwd(), outFile)} from packages/pixel-engine/src/index.ts`
);
