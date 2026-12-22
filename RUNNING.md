# Keeping Masareef running

`npm run dev` is the development server: it recompiles on every change, which is
what you want while building and the wrong thing for daily use. For an app you
actually rely on, build once and run the production server.

```bash
npm run build
```

```bash
npm run start
```

That's faster, uses far less memory, and doesn't fall over when a file changes.
Re-run `npm run build` after any code change.

---

## Reaching it from your phone on the same Wi-Fi

`npm run start` only listens on the PC itself. To let other devices in the house
connect:

```bash
npm run start:lan
```

Then on your phone, open:

```
http://192.168.1.25:3000
```

That's this PC's current address on your network. It can change when the router
restarts — a fixed address (DHCP reservation in your router, or a static IP) makes
it permanent.

Two things to expect the first time:

- **Windows Firewall** will ask whether to allow Node.js. Allow it on **Private**
  networks only.
- **`AUTH_URL` in `.env` points at `http://localhost:3000`.** Sign-in redirects use
  it, so for phone access change it to `http://192.168.1.25:3000` and restart.

The PC has to be switched on and awake. Sleep will drop the connection — check
Settings → System → Power for the sleep timeout.

---

## Starting with Windows

```bash
npm run app:with-windows
```

Run it once. From then on Masareef starts, with no window, when you sign in to
Windows, and opens in your browser. If it crashes it starts again by itself.

It's an ordinary shortcut in your Startup folder. Switch it off in **Task Manager
→ Startup apps**, or remove it with
`npm run app:with-windows -- -Remove`. To keep the app starting but not open the
browser, delete `--open` from the shortcut's target.

It runs when you sign in rather than when the PC boots because Google Drive's
folder, where the daily backup goes, only exists once you're signed in.

```bash
npm run app:stop
```

```bash
npm run app:start
```

After changing the code: stop, `npm run build`, start. What it's doing is written
to `logs/app.log`.

---

## Reaching it when you're not at home

A PC at home is only reachable from home. Two ways past that, in increasing order
of effort:

1. **Tailscale** — installs on the PC and your phone, puts them on a private
   network wherever they are. Nothing is exposed to the public internet. Easiest
   safe option.
2. **Cloudflare Tunnel** — gives the app a real public HTTPS address without
   opening a router port.
3. **Host it properly** — see [DEPLOYING.md](DEPLOYING.md). Then it's online
   whether your PC is on or not, which is the real answer if the family is going
   to use it.

**Don't** forward a router port straight to it. That publishes your finances to
the whole internet behind one password.

---

## Backups

**Settings → Backup → Daily backup** saves a copy into a folder every day while
the app is running, and keeps the last 30 days. Choose a folder that Google Drive
or OneDrive keeps in sync and the copies survive this PC. Today's file is
refreshed, at most once an hour, when something changed. If a backup fails, the
menu says so in red under "Save backup".

The folder is a setting of this PC, so it isn't part of a backup file. The files
hold all your finances in plain text: keep the folder private.

**Download backup** gives you the same single file by hand, receipts included.
