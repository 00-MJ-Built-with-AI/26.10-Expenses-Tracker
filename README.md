# Masareef — مصاريف

A phone-first expense tracker built around three things most expense apps get wrong:
recurring bills whose amount changes, installment plans, and editing a repeating
item without wrecking its history.

- **English + Arabic**, with a real RTL layout
- **JOD-aware** — the dinar has three decimals, and money is stored as integer fils, never floats
- **Phone, tablet and desktop** — one layout that adapts, not a shrunken phone app
- Installable to the home screen (PWA)

## How it adapts

| | Phone (<768px) | Tablet (768–1023px) | Desktop (≥1024px) |
|---|---|---|---|
| Navigation | Bottom bar + floating **+** | Bottom bar + floating **+** | Left sidebar with every destination |
| Sheets | Slide up from the bottom | Centred modal | Centred modal |
| Home | One column | One column, wider | Two columns side by side |
| Accounts | Swipeable strip | 3-up grid | 2-up grid |
| Amount entry | On-screen numpad | Numpad | Numpad **plus** keyboard — type digits, `.`, Backspace, Enter |

The sidebar is positioned with logical properties, so in Arabic it moves to the
right-hand side without a second stylesheet. Pinch-zoom is deliberately left
enabled — locking it is an accessibility failure.

---

## Running it

```bash
npm run dev
```

Then open http://localhost:3000.

First time only:

```bash
npm install
npm run db:migrate
npm run db:seed
```

### Other commands

| Command | What it does |
|---|---|
| `npm run lint` | ESLint, including the React Compiler rules |
| `npm run check:core` | Money, dates, recurrence and installment maths (38 checks, no database) |
| `npm run check:plans` | Materialisation and the four edit scopes, against the database (34 checks) |
| `npm run check:migration` | Export/import round trip on throwaway databases (23 checks) |
| `npm run db:export` | Dump everything to `masareef-export.json` — a full backup |
| `npm run db:import` | Load that file into the current database |
| `npm run db:studio` | Browse the database in a GUI |
| `npm run db:reset` | Wipe and re-seed — **deletes all your data** |

---

## The three ideas the app is built on

1. **Transaction** — money that actually moved.
2. **Plan** — a template that generates money movements. Either `recurring`
   (electricity, rent) or `installment` (12 months of something).
3. **Occurrence** — one dated slot produced by a plan. It sits in "Due" until you
   confirm it, and only then becomes a Transaction that touches your balance.

That third one is what makes everything else work. Because an occurrence is a real
row, it can be edited, skipped or paid on its own — and because it isn't a
Transaction until confirmed, a bill whose real amount differs from the estimate
never silently corrupts your balance.

### The edit-scope question

Editing any occurrence of a repeating plan asks which ones the change applies to:

| Scope | What happens |
|---|---|
| **Only this one** | Written as an override on that occurrence, and flagged `isException` so a later series-wide edit won't overwrite it |
| **This and all future** | The series is **split**: the old plan gets an end date, a new plan starts at that date with the new values, and every occurrence from there moves across. Both keep the same `seriesId` so history stays traceable |
| **All of them** | The plan's defaults and every non-exception occurrence are rewritten, past included — and any transaction already recorded is updated to match |
| **All past ones** | Same, but only up to the edited date. The plan's own defaults are left alone so the future keeps its current values |

Deleting offers the same four choices.

### Amounts that change every month

A recurring plan is either `fixed` or `variable`. A variable one (electricity, water)
stores an estimate for forecasting, and asks for the real figure when you confirm
payment. The confirmation is pre-filled and pre-selected, so a fixed bill is still
one tap.

### Installments

Enter **total + months** and the monthly payment is worked out; enter
**monthly + months** and the total is. Both fields stay live. A down payment becomes
occurrence 1 on the start date with the monthly payments beginning a month later,
and the rounding remainder lands on the final payment so the schedule always sums
back to the exact total. Early payoff settles everything outstanding in one
transaction and closes the plan.

---

## How things are stored

**Money** is an integer in the currency's minor unit. JOD has three decimals
(1 dinar = 1000 fils), USD has two. `src/lib/money.ts` owns every conversion,
including `splitEvenly`, which is what guarantees an installment schedule adds up.

**Dates** for due dates and transaction dates are `"YYYY-MM-DD"` strings, not
timestamps. A bill due on the 5th is due on the 5th in every timezone. Only real
moments (`createdAt`, `paidAt`) use `DateTime`.

**Enums** are plain strings with their allowed values in `src/lib/enums.ts`. SQLite
has no native enums, and avoiding them keeps the schema portable to Postgres by
changing one line of the datasource.

**The 31st problem**: a monthly series keeps its *anchor day* rather than walking
forward from the last date, so a bill on the 31st lands on 31 Jan, 28 Feb, 31 Mar —
it doesn't get permanently stuck on the 28th.

---

## Layout

```
src/
  app/
    actions/          server actions — every write goes through requireWrite()
    api/              auth endpoints, CSV export, receipt upload/serve
    plans/            plan list, create, detail
    transactions/     activity list with filters
    reports/          breakdowns, budgets, cash-flow forecast
    debts/            who owes whom
    settings/         language, month cycle, areas/categories/accounts, people
    login/ register/  authentication
    invite/[token]/   accepting a share link
  components/
    quick-add/        the + sheet: numpad, smart defaults, quick entries
    plans/            plan form, cards, occurrence list, edit-scope dialog
    due/              due list and payment confirmation
    transactions/     list, row, editor, filters, receipts
    reports/          breakdown bars, forecast, budgets
    settings/         area/category/account/template/member managers
    ui/               sheet, numpad, pickers, icons
  lib/
    money.ts          minor units, parsing, formatting, even splitting
    dates.ts          plain dates, month anchors, salary-day cycles
    recurrence.ts     rule → dates
    installments.ts   two-way maths, schedules, payoff
    plans/service.ts  materialisation and the four edit scopes
    reports.ts        breakdowns, forecast, budget progress
    filters.ts        URL filters, shared by the list and the CSV export
    storage.ts        receipt files — the one place to swap for object storage
    auth.ts           Auth.js config (credentials + optional Google)
    workspace.ts      session → workspace + role, and the write guards
    i18n/             en + ar dictionaries, RTL
prisma/
  schema.prisma       the data model, heavily commented
scripts/              the two check scripts
```

---

## Two ways to look at activity

The Activity screen has a **List / Groups** switch.

- **List** answers "what happened lately" — day-grouped, newest first.
- **Groups** answers "where is my money going" — one row per **category**, **area**
  or **account**, biggest spend first, with each one's share of the total.

Tapping any group drills straight into the list filtered to it, carrying the
current period across. Active filters show as chips you can tap to remove, above
a running total, so you always know why you're looking at a subset.

Both views read the same query string and build the same `where` clause, so they
can never disagree — and the CSV export downloads exactly what's on screen.
Untagged records get their own "Uncategorised" row rather than being hidden,
which would make the percentages lie.

Period shortcuts (This month / Last month / This year / All time) just write the
same `from`/`to` params the filter sheet uses, and respect your financial month
start day.

## Accounts and sharing

The app requires signing in. On a fresh install, register at `/register` — the first
user to sign in **adopts any workspace that has no members yet**, so data recorded
before logins existed is never stranded.

Settings → People → Invite someone generates a single-use link (7 days) for an
**Editor** or a **Viewer**. Every write goes through `requireWrite()` on the server,
so a viewer can't change anything even by calling the action directly.

Google sign-in appears automatically once `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`
are set — see [DEPLOYING.md](DEPLOYING.md).

**Settings → Change password** changes it. If you signed in with Google and have no
password yet, the same panel sets one so you can use either route. Changing an
existing password always requires the current one, so an unlocked session can't be
used to lock the real owner out.

---

## Backups

**Settings → Backup → Download backup** gives you one file containing everything
in the workspace — areas, categories, accounts, transactions, plans, occurrences,
budgets, debts, templates and the receipt images themselves (embedded, up to 25 MB).

**Restore** takes that file back. It's owner-only and destructive by design: it
replaces everything rather than merging, because a merge would leave duplicates
with no way to tell which copy was real. People you've invited keep their access.

The file deliberately contains **no users and no password hashes**, so it's safe to
store or email to yourself. Every id is remapped on restore, which means the same
file can be imported into a different workspace without colliding.

## Keeping it running

`npm run dev` is for development. For daily use build once and run the production
server — and `npm run start:lan` makes it reachable from your phone on the same
Wi-Fi. Startup-on-boot, remote access and the firewall details are in
[RUNNING.md](RUNNING.md).

## Moving to a server

Both of the awkward parts are handled and tested:

- **Data** — `npm run db:export` then `npm run db:import` moves everything to
  Postgres, foreign keys and self-references intact.
- **Receipts** — set `S3_BUCKET` and friends and the S3 driver takes over; no code
  change. `npm run db:migrate-files` carries existing files across.

Full walkthrough in [DEPLOYING.md](DEPLOYING.md).

## Known gaps

- **Reminders are in-app only** — a badge on the Plans tab and the Due list. No push
  or email, by choice.
- **No bank-statement import.** The CSV export goes out; nothing comes in yet.

---

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind · Prisma 7 · SQLite

The schema avoids anything SQLite-specific, so moving to hosted Postgres for
deployment is a datasource change plus a fresh migration, not a rewrite.
