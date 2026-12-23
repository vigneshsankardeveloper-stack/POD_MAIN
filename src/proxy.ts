import { NextResponse } from "next/server";

// Name of the backend's login cookie (COOKIE in POD_BACK_END/.env).
const AUTH_COOKIE = process.env.AUTH_COOKIE_NAME || "honeyBunn";

// No login cookie: send admin pages to /login before they render.
// An expired cookie still gets through; the page then gets 401 from the backend and redirects.
// API calls only pass through: that adds X-Forwarded-For, which rewrites leave out and the audit log needs for IPs.
export function proxy(request: any) {
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next({ request: { headers: new Headers(request.headers) } });
  if (!request.cookies.has(AUTH_COOKIE)) {
    const url = new URL("/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/api/:path*", "/home/:path*", "/user-management/:path*", "/role-management/:path*", "/menu-management/:path*", "/dashboard/:path*", "/catalog/:path*", "/orders/:path*", "/fulfilment/:path*", "/shipping-companies/:path*", "/returns/:path*", "/customers/:path*", "/coupons/:path*", "/cms/:path*", "/reports/:path*", "/settings/:path*", "/audit-log/:path*", "/cart-tracking/:path*", "/wishlist-tracking/:path*", "/shipping-rules/:path*", "/api-keys/:path*"],
};
