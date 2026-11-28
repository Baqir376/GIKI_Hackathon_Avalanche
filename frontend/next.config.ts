import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Single origin: the browser (and a buyer's phone via a tunnel) only talks to this app; /api is proxied to FastAPI.
  // Let a phone open the app through a tunnel during `next dev` (buyer's WhatsApp link, Meta webhooks).
  allowedDevOrigins: ["*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.app"],
  // AI extraction (vision + cross-check + rate-limit backoff) can exceed the 30s default proxy timeout.
  experimental: { proxyTimeout: 180_000 },
  // Old single-area routes now live in the /app workspace.
  async redirects() {
    return ["supplier", "buyer", "bank", "registry", "attack", "audit"].map((r) => ({ source: `/${r}`, destination: `/app/${r}`, permanent: false }))
      .concat([{ source: "/receivables/:id", destination: "/app/receivables/:id", permanent: false }]);
  },
  async rewrites() {
    const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  cacheComponents: true,
  partialPrefetching: true,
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
