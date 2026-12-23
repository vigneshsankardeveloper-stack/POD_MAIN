import { NextResponse, type NextRequest } from "next/server";

// Gives the back end the visitor's IP (store activity log): rewrites do not send it on their own, but requests that
// pass through here carry X-Forwarded-For.
export function proxy(request: NextRequest) {
  return NextResponse.next({ request: { headers: new Headers(request.headers) } });
}

export const config = { matcher: "/api/store/:path*" };
