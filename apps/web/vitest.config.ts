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
      "../../packages/domain-pet-care/tests/**/*.test.ts",
      "../../packages/domain-study-schedule/tests/**/*.test.ts",
      "../../packages/open-connectors/tests/**/*.test.ts",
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
      "@respec/feature-contract": path.resolve(
        __dirname,
        "../../packages/feature-contract/src/index.ts"
      ),
      "@respec/domain-pet-care": path.resolve(
        __dirname,
        "../../packages/domain-pet-care/src/index.ts"
      ),
      "@respec/domain-study-schedule": path.resolve(
        __dirname,
        "../../packages/domain-study-schedule/src/index.ts"
      ),
      "@respec/open-connectors": path.resolve(
        __dirname,
        "../../packages/open-connectors/src/index.ts"
      ),
    },
  },
});
