// Runs the site build tests from a clean checkout:  node migration/test-all.mjs
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const tests = ["lean-elite-public/public.test.mjs", "lean-elite-home/home.test.mjs",
  "lean-elite-accepted/lean-elite-functional/stats-feed.test.mjs"];
process.exitCode = spawnSync(process.execPath, ["--test", ...tests.map(name => join(here, name))], { cwd: resolve(here, ".."), stdio: "inherit" }).status;
