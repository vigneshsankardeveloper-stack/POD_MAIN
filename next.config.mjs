// The browser calls /api/*, and Next forwards it to the Express backend.
// Same origin for the browser, so the backend's httpOnly login cookie just works.
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:3002";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Hide the idle dev-only "N" badge: it sat over the sidebar's profile / Log out area.
  // Compile and runtime errors still show their badge and overlay.
  devIndicators: false,
  // Dev only: let other devices on the local network (e.g. http://192.168.1.27:3000) load the dev scripts.
  // Without this Next blocks them, the page never becomes interactive and forms just reload.
  allowedDevOrigins: ["192.168.1.27", "192.168.*.*", "10.*.*.*"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/:path*` }];
  },
};

export default nextConfig;
