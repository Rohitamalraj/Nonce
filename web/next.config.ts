import type { NextConfig } from "next";

const NONCE_URL = process.env.NONCE_URL ?? "http://localhost:8787";

const nextConfig: NextConfig = {
  // The browser talks to the Nonce agent through this app (one origin, no CORS).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${NONCE_URL}/api/:path*` }];
  },
};

export default nextConfig;
