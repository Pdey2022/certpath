// Boot only the full local Worker. Relative env paths resolve against the
// generated config, so pass the absolute path to the ignored settings file.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
const cwd = import.meta.dirname;
const config = resolve(cwd, "build/server/wrangler.json");
const worker = JSON.parse(readFileSync(config, "utf8"));
const env = resolve(cwd, ".dev.vars");
const db = worker.d1_databases ?? [];
if (worker.name !== "certpath-foundation" || db.length !== 1 ||
    db[0].database_name !== "certpath-local" || db[0].remote ||
    db[0].database_id !== "00000000-0000-0000-0000-000000000000" ||
    !/^PUBLIC_SITE_ORIGIN=https:\/\/127\.0\.0\.1:8787$/m.test(readFileSync(env, "utf8"))) {
  throw Error("Expected the local build and local HTTPS settings. Run npm run build and check .dev.vars.");
}
const wrangler = createRequire(import.meta.url).resolve("wrangler/package.json");
const result = spawnSync(process.execPath, [
  resolve(wrangler, "../bin/wrangler.js"), "dev", "--local", "--ip", "127.0.0.1",
  "--port", "8787", "--local-protocol", "https", "--upstream-protocol", "https",
  "--env-file", env, "--persist-to", ".wrangler/state", "-c", config,
], { cwd, stdio: "inherit" });
process.exitCode = result.status ?? 1;
