// The browser calls /api/*, and Next forwards it to the Express backend's public /store routes.
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:3002";

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  async rewrites() {
    return [{ source: "/api/store/:path*", destination: `${BACKEND_URL}/store/:path*` }];
  },
};

export default nextConfig;
