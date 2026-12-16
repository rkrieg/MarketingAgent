import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { readSession, sessionCookie } from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const email = await readSession(request.cookies.get(sessionCookie.name)?.value);
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/app") && !email) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (pathname === "/login" && email) {
    return NextResponse.redirect(new URL("/app", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/login"],
};
