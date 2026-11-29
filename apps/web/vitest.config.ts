import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  oxc: {
    jsx: {
      runtime: "automatic",
    },
  },
  test: {
    fileParallelism: false,
    include: [
      "tests/**/*.test.ts",
      "../../packages/pixel-engine/tests/**/*.test.ts",
    ],
    env: {
      DATABASE_URL: "file:./test.db",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@respec/pixel-engine": path.resolve(
        __dirname,
        "../../packages/pixel-engine/src/index.ts"
      ),
    },
  },
});
