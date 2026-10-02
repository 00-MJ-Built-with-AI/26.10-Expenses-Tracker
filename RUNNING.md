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

## Starting automatically when Windows boots

### The simple way: Task Scheduler

1. Open **Task Scheduler** → **Create Task** (not "Basic Task")
2. **General**: name it `Masareef`, tick **Run whether user is logged on or not**
3. **Triggers** → New → **At startup**
4. **Actions** → New →
   - Program: `C:\Program Files\nodejs\npm.cmd`
   - Arguments: `run start:lan`
   - Start in: `C:\Users\Jouza\Claude-Code\expense-app`
5. **Settings**: tick **If the task fails, restart every** 1 minute

No extra software, survives reboots, and runs before you log in.

### The better way if you want restarts and logs: PM2

```bash
npm install -g pm2 pm2-windows-startup
```

```bash
pm2 start npm --name masareef -- run start:lan
```

```bash
pm2 save && pm2-startup install
```

PM2 restarts the app if it crashes, keeps logs (`pm2 logs masareef`), and brings
it back after a reboot. `pm2 status` shows whether it's alive.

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

Whichever way you run it, take backups: **Settings → Backup → Download backup**
gives you a single file containing everything, receipts included. The database is
also just one file — `dev.db` — so copying it somewhere safe is a complete
snapshot.
