import type { MetadataRoute } from "next";

const SITE = process.env.SITE_URL || "http://localhost:3011";
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/account", "/checkout", "/cart"] }, sitemap: `${SITE}/sitemap.xml` };
}
