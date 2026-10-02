import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

// Only the edge-safe config here — see lib/auth.config.ts.
export const { auth: middleware } = NextAuth(authConfig);

export default middleware;

export const config = {
  matcher: [
    /*
     * Everything except Next internals, the auth endpoints themselves, and
     * static assets. Without the auth exclusion the redirect would loop.
     */
    "/((?!api/auth|_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest).*)",
  ],
};
