import coverage from "istanbul-lib-coverage";
const { createCoverageMap } = coverage;
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const map = createCoverageMap({});
function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collect(path);
    else if (entry.name.endsWith(".coverage.json"))
      map.merge(JSON.parse(readFileSync(path, "utf8")));
  }
}
collect("test-results");
if (!map.files().length)
  throw new Error(
    "No browser coverage artifacts found. Run the browser suite first.",
  );
const modules = {};
for (const name of ["public/app.js", "public/sw.js"]) {
  const { branches } = map.fileCoverageFor(name).toSummary().toJSON();
  modules[name] = branches;
  if (!branches.total || branches.covered !== branches.total) {
    console.error(name, "requires 100% branch coverage", branches);
    process.exitCode = 1;
  }
}
const summary = map.getCoverageSummary().toJSON();
console.log(JSON.stringify(summary, null, 2));
mkdirSync("runtime/reports", { recursive: true });
writeFileSync(
  "runtime/reports/browser-coverage.json",
  JSON.stringify({ summary, modules, files: map.toJSON() }, null, 2),
);
