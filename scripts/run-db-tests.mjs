import { spawnSync } from "node:child_process";

const result = spawnSync(
  "npx",
  ["vitest", "run", "--config", "vitest.integration.config.ts"],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      RUN_DB_INTEGRATION_TESTS: "true",
    },
  }
);

process.exit(result.status ?? 1);
