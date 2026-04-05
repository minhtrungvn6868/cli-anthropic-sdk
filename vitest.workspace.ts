import { defineWorkspace } from "vitest/config";

export default defineWorkspace([
  "packages/*/vitest.config.ts",
  "cli/vitest.config.ts",
  "vitest.e2e.config.ts",
  "vitest.integration.config.ts",
]);
