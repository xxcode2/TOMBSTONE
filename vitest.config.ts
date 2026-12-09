import path from "node:path";
import { defineConfig } from "vitest/config";

/** Mirror tsconfig's `@/*` -> `src/*` so route/component tests can
 * import the same paths the app uses. */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
