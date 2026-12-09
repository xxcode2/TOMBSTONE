import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* cacheComponents is off: the API routes use `dynamic = "force-dynamic"`,
     which Next 16 rejects under cacheComponents. Route handlers stay
     dynamic (they proxy live GeckoTerminal data) and pages fetch them
     client-side, so no prerender caching is needed. */
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
