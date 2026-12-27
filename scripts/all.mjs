// Runs one npm script in every app at the same time: node scripts/all.mjs dev
// "setup" installs exactly what each app's package-lock.json says. Apps without the script are skipped.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { APPS, ROOT } from "./apps.mjs";

const task = process.argv[2];
if (!task) { console.error("Which script? For example: node scripts/all.mjs dev"); process.exit(1); }
const keepsRunning = task === "dev" || task === "start";
const windows = process.platform === "win32";
const scriptsOf = (folder) => JSON.parse(readFileSync(new URL(`${folder}/package.json`, ROOT), "utf8")).scripts || {};
const apps = APPS.filter((a) => task === "setup" || scriptsOf(a.folder)[task]);
if (!apps.length) { console.error(`No app has a "${task}" script.`); process.exit(1); }

let stopping = false;
let crashed = false;
const running = new Map();
// Each app runs in a process group of its own, so its children (tsx, next) stop with it.
const stopAll = () => {
  stopping = true;
  for (const child of running.values()) {
    try { if (windows) child.kill(); else process.kill(-child.pid, "SIGTERM"); } catch { /* it has already stopped */ }
  }
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stopAll);

const run = ({ name, folder }) => new Promise((resolve) => {
  const child = spawn("npm", task === "setup" ? ["ci"] : ["run", task], { cwd: fileURLToPath(new URL(folder, ROOT)), detached: !windows, shell: windows, stdio: ["ignore", "pipe", "pipe"] });
  running.set(name, child);
  for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) createInterface({ input: from }).on("line", (line) => to.write(`${name.padEnd(6)} | ${line}\n`));
  let done = false;
  const end = (ok) => {
    if (done) return;
    done = true;
    running.delete(name);
    if (keepsRunning && !stopping) { crashed = true; console.error(`${name} stopped, so the others are stopped too.`); stopAll(); }
    resolve({ name, ok });
  };
  child.on("error", (error) => { console.error(`${name}: ${error.message}`); end(false); });
  child.on("close", (code) => end(code === 0));
});

const results = await Promise.all(apps.map(run));
const failed = results.filter((r) => !r.ok).map((r) => r.name);
if (!keepsRunning) console.log(failed.length ? `\n${task} failed: ${failed.join(", ")}` : `\n${task} finished: ${results.map((r) => r.name).join(", ")}`);
process.exitCode = crashed || (failed.length && !stopping) ? 1 : 0;
