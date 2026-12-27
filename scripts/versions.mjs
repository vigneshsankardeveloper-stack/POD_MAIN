// Checks that the apps are locked to the same version of every package they share.
import { readFileSync } from "node:fs";
import { APPS, ROOT } from "./apps.mjs";

const seen = new Map();
for (const { name, folder } of APPS) {
  const { packages } = JSON.parse(readFileSync(new URL(`${folder}/package-lock.json`, ROOT), "utf8"));
  const own = packages[""];
  for (const dep of Object.keys({ ...own.dependencies, ...own.devDependencies })) {
    if (!seen.has(dep)) seen.set(dep, []);
    seen.get(dep).push([name, packages[`node_modules/${dep}`]?.version]);
  }
}
const apart = [...seen].filter(([, uses]) => new Set(uses.map(([, version]) => version)).size > 1);
for (const [dep, uses] of apart) console.error(`${dep}: ${uses.map(([name, version]) => `${name} ${version}`).join(", ")}`);
if (apart.length) { console.error("\nRun npm update <package> in the app that is behind."); process.exit(1); }
console.log(`Shared packages match in ${APPS.map((a) => a.name).join(", ")}.`);
