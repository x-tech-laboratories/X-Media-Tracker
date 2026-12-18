// X-App's test preset, with X-Movies's coverage floor, which only rises.

import { defineConfig, mergeConfig } from "vitest/config";
import { vitest_config } from "@x-tech-laboratories/x-app/config/vitest";

// Tests read local dates, so every run uses the same time zone.
process.env.TZ = "UTC";

export default mergeConfig(
  vitest_config(),
  defineConfig({
    test: {
      coverage: {
        thresholds: {
          lines: 81,
          statements: 78,
          functions: 71,
          branches: 70,
        },
      },
    },
  }),
);
