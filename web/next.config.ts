import type { NextConfig } from "next";

const NONCE_URL = process.env.NONCE_URL ?? "http://localhost:8787";

const nextConfig: NextConfig = {
  // A Scout query (live web search + x402 settlement) can take over a minute; the default proxy gives up at 30s.
  experimental: { proxyTimeout: 150_000 },
  // The browser talks to the Nonce agent through this app (one origin, no CORS).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${NONCE_URL}/api/:path*` }];
  },
};

export default nextConfig;
