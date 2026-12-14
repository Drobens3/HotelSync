import { NextResponse, type NextRequest } from "next/server";

/**
 * Lightweight route guard: send visitors without any session cookie to sign-in.
 * This is a UX convenience only; every API call is authenticated and
 * authorized by the backend.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("hs_access") || request.cookies.has("hs_csrf");
  if (!hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*"] };
