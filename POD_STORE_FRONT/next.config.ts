import type { NextConfig } from "next";

// The browser calls /api/*, and Next forwards it to the Express backend's public /store routes.
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:3002";

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  // Small copies of the artwork for the round design buttons (smallArt in looks.ts). The address carries a version, so a copy can be kept for a day.
  images: { localPatterns: [{ pathname: "/api/store/designs/**" }], minimumCacheTTL: 86400 },
  // API calls go through src/proxy.ts, which cuts bodies off at 10 MB by default; a shopper's own picture can be 25 MB.
  experimental: { proxyClientMaxBodySize: "26mb" },
  async rewrites() {
    return [{ source: "/api/store/:path*", destination: `${BACKEND_URL}/store/:path*` }];
  },
};

export default nextConfig;
