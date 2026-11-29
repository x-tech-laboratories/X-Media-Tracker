// X-App's test preset, with X-Media-Tracker's coverage floor, which only rises.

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
          autoUpdate: (new_threshold) => Math.floor(new_threshold),
          lines: 78,
          statements: 74,
          functions: 67,
          branches: 64,
        },
      },
    },
  }),
);
