// vitest.config.ts: settings for vitest, the program that runs our tests.
// Run all tests with `npm test`.

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Which files are tests: every file ending in ".test.ts" under test/.
    include: ["test/**/*.test.ts"],

    // "node" means tests run in plain Node.js (no browser). The core code
    // reads and writes files, so it needs Node.
    environment: "node",
  },
});
