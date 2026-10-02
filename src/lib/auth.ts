import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { db } from "./db";
import { authConfig } from "./auth.config";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

/**
 * Google is only registered when its credentials are actually present, so the
 * app runs locally with email/password alone and gains the Google button the
 * moment AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are set — no code change.
 */
const googleConfigured = !!process.env.AUTH_GOOGLE_ID && !!process.env.AUTH_GOOGLE_SECRET;

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    ...(googleConfigured
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
            allowDangerousEmailAccountLinking: true,
          }),
        ]
      : []),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const user = await db.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        });
        // A user created via Google has no password hash; compare against a
        // dummy anyway so the response time doesn't reveal which case it was.
        const hash = user?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin";
        const valid = await bcrypt.compare(parsed.data.password, hash);

        if (!user || !user.passwordHash || !valid) return null;

        return { id: user.id, email: user.email, name: user.name, image: user.image };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    /**
     * Google hands us a verified email but no row in our database. Create the
     * user on first sign-in, and adopt the id we generate so the rest of the
     * app only ever deals with our own ids.
     */
    async signIn({ user, account }) {
      if (account?.provider !== "google" || !user.email) return true;

      const email = user.email.toLowerCase();
      const existing = await db.user.findUnique({ where: { email } });

      if (existing) {
        user.id = existing.id;
        return true;
      }

      const created = await db.user.create({
        data: { email, name: user.name ?? null, image: user.image ?? null },
      });
      user.id = created.id;
      return true;
    },
  },
});

export const isGoogleEnabled = googleConfigured;

/** The signed-in user's id, or null. */
export async function currentUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}
