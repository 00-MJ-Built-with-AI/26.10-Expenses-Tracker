# Deploying Masareef

Running locally needs nothing but `npm run dev`. Putting it online so your phone
and your family can reach it needs three things: a database, a host, and somewhere
to keep receipt images.

Everything below is on a free tier at the time of writing. **You create these
accounts yourself** — I can prepare the config and walk you through it, but the
sign-ups and the billing details are yours.

---

## What has to change, and why

| Local | Deployed | Why |
|---|---|---|
| SQLite file (`dev.db`) | Hosted Postgres | A serverless host has no persistent disk — a SQLite file would be wiped on every deploy |
| Receipts in `uploads/` | Object storage | Same reason: the filesystem is read-only and temporary |
| `AUTH_SECRET` in `.env` | Environment variable on the host | The local one is fine for local; production gets its own |
| `http://localhost:3000` | Your real URL | Auth callbacks must match the actual origin |

The schema was written to be portable — no SQLite-specific types, no native
enums — so the database move is a provider swap and a fresh migration, not a
rewrite.

---

## 1. Database

Create a Postgres database (Neon, Supabase, and Prisma Postgres all have free
tiers) and copy its connection string.

### Take your data with you

Do this **first**, while the app is still on SQLite:

```bash
npm run db:export
```

That writes `masareef-export.json` — every table, in full. It's a complete
backup as well as the migration vehicle, and it's gitignored because it contains
all your financial data.

### Switch the schema over

Change one line in `prisma/schema.prisma`:

```prisma
datasource db {
  provider = "postgresql"
}
```

Point `DATABASE_URL` at the new Postgres database, then throw away the old
SQLite-flavoured migrations and generate a Postgres one:

```bash
rm -rf prisma/migrations && npx prisma migrate dev --name init
```

### Load your data in

```bash
npm run db:import
```

It inserts in foreign-key order, handles the two self-referencing tables
(a category inside a group, a plan split off another plan) in two passes, and
verifies every table's row count before declaring success. It refuses to run if
the target already has data — add `-- --force` to overwrite.

**Starting fresh instead?** Skip the export/import and run `npm run db:seed` for
the default areas, categories and accounts.

### Is the migration trustworthy?

```bash
npm run check:migration
```

That builds a fixture containing every awkward case — a split plan series, a
nested category, a paid occurrence linked to its transaction, a debt, a
budget — exports it, imports it into a second throwaway database, and asserts
23 things about the result. It cleans up after itself and never touches your
real database.

---

## 2. Host

Vercel is the path of least resistance for a Next.js app. Push this folder to a
GitHub repository, import it in Vercel, and set these environment variables:

```
DATABASE_URL      = your Postgres connection string
AUTH_SECRET       = a fresh random value, NOT the local one
AUTH_URL          = https://your-app.vercel.app
```

Generate a production secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Add `postinstall` so the Prisma client is generated during the build:

```json
"scripts": {
  "postinstall": "prisma generate"
}
```

---

## 3. Receipts

Receipts switch from local disk to object storage by **setting environment
variables — no code change**. The moment `S3_BUCKET` is present, the S3 driver in
`src/lib/storage.ts` takes over.

```
S3_BUCKET            = your-bucket
S3_REGION            = auto            # or e.g. eu-central-1 on AWS
S3_ENDPOINT          = https://<account>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID     = ...
S3_SECRET_ACCESS_KEY = ...
S3_PREFIX            = receipts/       # optional
```

Works with AWS S3, Cloudflare R2, Supabase Storage and MinIO — they differ only
in `S3_ENDPOINT` (omit it entirely for AWS).

Already have receipts saved locally? Move them across with their keys intact:

```bash
npm run db:migrate-files
```

**Keep the bucket private.** Files are never served from a public URL —
everything goes through `/api/attachments/[id]`, which checks the workspace
first. A public bucket would hand out receipts to anyone who guessed a key.

---

## 4. Google sign-in (optional)

In Google Cloud Console: create an OAuth 2.0 Client ID (type: Web application).

- Authorised JavaScript origin: `https://your-app.vercel.app`
- Authorised redirect URI: `https://your-app.vercel.app/api/auth/callback/google`

Then set on the host:

```
AUTH_GOOGLE_ID     = the client id
AUTH_GOOGLE_SECRET = the client secret
```

The "Continue with Google" button appears by itself once both are present — the
code already checks for them.

---

## 5. Inviting your family

Settings → People → Invite someone. Pick **Editor** (can add and change things)
or **Viewer** (read-only), and send them the link. It works once and expires
after seven days. They sign in or register, and land in your workspace.

The first person to sign in on a fresh deployment becomes the owner of any
workspace that has no members yet — which is how your existing local data got
adopted when you registered.

---

## Backups

With Postgres, use your provider's automated backups. Locally, `dev.db` is a
single file — copying it somewhere safe is a complete backup, and the CSV export
is a readable second copy.
