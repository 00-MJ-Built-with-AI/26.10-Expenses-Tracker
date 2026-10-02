import type { NextAuthConfig } from "next-auth";

/**
 * The edge-safe half of the auth config.
 *
 * Middleware runs on the edge runtime, where bcrypt and the database client
 * can't go. Keeping the providers out of this file means the middleware bundle
 * stays tiny and doesn't try to pull Prisma in with it.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
  },
  session: {
    // Credentials sign-in requires JWT sessions; it also means no database
    // round trip on every request.
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 30,
  },
  callbacks: {
    authorized({ auth, request }) {
      const signedIn = !!auth?.user;
      const { pathname } = request.nextUrl;

      const isPublic =
        pathname.startsWith("/login") ||
        pathname.startsWith("/register") ||
        pathname.startsWith("/invite");

      if (isPublic) {
        // Already signed in? Don't sit on the login page.
        if (signedIn && !pathname.startsWith("/invite")) {
          return Response.redirect(new URL("/", request.nextUrl));
        }
        return true;
      }

      return signedIn;
    },
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
  providers: [],
} satisfies NextAuthConfig;
