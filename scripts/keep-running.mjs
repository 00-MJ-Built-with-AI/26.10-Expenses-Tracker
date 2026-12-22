/**
 * Keeps the built app running, with no window.
 *
 *   node scripts/keep-running.mjs          start it, and start it again if it crashes
 *   node scripts/keep-running.mjs --open   the same, and open it in the browser once
 *   node scripts/keep-running.mjs --stop   stop it
 *
 * Starting it twice does nothing: the second one sees the port in use and
 * leaves. What it does is written to logs/app.log.
 */

import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, openSync, closeSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.MASAREEF_PORT ?? 3000);
const logs = path.join(root, "logs");
const name = port === 3000 ? "app" : `app-${port}`;
const logFile = path.join(logs, `${name}.log`);
/** Asking to stop is a file, not a process id: Windows gives old ids to new programs. */
const stopFile = path.join(logs, `${name}.stop`);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function inUse() {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

function log(text) {
  appendFileSync(logFile, `${new Date().toISOString()}  ${text}\n`);
}

/** Resolves when the app ends: true if it was asked to stop, false if it fell over. */
function runOnce() {
  return new Promise((resolve) => {
    if (existsSync(logFile) && statSync(logFile).size > 5_000_000) renameSync(logFile, `${logFile}.old`);
    const out = openSync(logFile, "a");
    const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
    const app = spawn(process.execPath, [next, "start", "-H", "0.0.0.0", "-p", String(port)], {
      cwd: root,
      windowsHide: true,
      stdio: ["ignore", out, out],
    });
    closeSync(out);

    let asked = false;
    const watch = setInterval(() => {
      if (asked || !existsSync(stopFile)) return;
      asked = true;
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { windowsHide: true });
      else app.kill();
    }, 500);
    const done = () => {
      clearInterval(watch);
      resolve(asked);
    };
    app.once("exit", done);
    app.once("error", (error) => (log(`could not start: ${error.message}`), done()));
  });
}

async function openWhenReady() {
  for (let tries = 0; tries < 120; tries++) {
    if (await inUse()) {
      const url = `http://localhost:${port}`;
      const [command, args] = process.platform === "win32" ? ["explorer.exe", [url]] : ["open", [url]];
      spawn(command, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
      return;
    }
    await wait(1000);
  }
}

mkdirSync(logs, { recursive: true });

if (process.argv.includes("--stop")) {
  if (!(await inUse())) {
    console.log("Masareef isn't running.");
  } else {
    writeFileSync(stopFile, "");
    for (let tries = 0; tries < 20 && (await inUse()); tries++) await wait(500);
    const still = await inUse();
    rmSync(stopFile, { force: true });
    console.log(still ? "It didn't stop: something else started it." : "Masareef stopped.");
    process.exitCode = still ? 1 : 0;
  }
} else {
  const already = await inUse();
  if (process.argv.includes("--open")) void openWhenReady();
  if (!already) {
    rmSync(stopFile, { force: true });
    log("starting");
    for (let pause = 2000; ; ) {
      const began = Date.now();
      if (await runOnce()) break;
      // A crash after a good run restarts at once; one that keeps failing backs off.
      pause = Date.now() - began > 60_000 ? 2000 : Math.min(pause * 2, 60_000);
      log(`ended by itself, starting again in ${pause / 1000}s`);
      await wait(pause);
      if (existsSync(stopFile)) break;
      if (await inUse()) {
        log("something else has the port now, leaving");
        break;
      }
    }
    log("stopped");
  }
}
