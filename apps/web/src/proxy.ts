import { NextResponse, type NextRequest } from "next/server";

/** Fast redirect to login for portal pages when there is no session cookie at all.
 * Role checks happen in each portal's layout (and, authoritatively, in the API). */
export function proxy(req: NextRequest) {
  if (!req.cookies.get("gy_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/account/:path*", "/work/:path*", "/merchant/:path*", "/support/:path*", "/admin/:path*"],
};
