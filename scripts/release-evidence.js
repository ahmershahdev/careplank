import { cpSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, basename } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(".");
const reportDir = resolve("runtime/reports");
mkdirSync(reportDir, { recursive: true });
const staging = resolve("runtime", "release-stage-" + Date.now());
mkdirSync(staging, { recursive: true });
const entries = [
  "src",
  "public",
  "scripts",
  "tests",
  "docs",
  "android",
  "ios",
  "package.json",
  "package-lock.json",
  "playwright.config.js",
  "Dockerfile",
  "compose.yaml",
  ".dockerignore",
  ".env.example",
  "README.md",
  "LICENSE",
  "SECURITY.md",
  "llms.txt",
  "llms-full.txt",
];
for (const entry of entries)
  if (existsSync(resolve(root, entry)))
    cpSync(resolve(root, entry), resolve(staging, entry), {
      recursive: true,
      filter: (path) =>
        ![
          "build",
          "node_modules",
          ".gradle",
          "Pods",
          "test-results",
          "runtime",
        ].includes(basename(path)),
    });
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
function command(args, { cwd = staging, capture = false } = {}) {
  const r = spawnSync(npm, args, {
    cwd,
    stdio: capture ? "pipe" : "inherit",
    encoding: "utf8",
    shell: process.platform === "win32",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  if (r.status !== 0 && !capture)
    throw new Error(`npm ${args.join(" ")} failed with code ${r.status}`);
  return r;
}
command(["ci"]);
command(["run", "check"]);
command(["test"]);
const audit = command(["audit", "--json"], { capture: true });
writeFileSync(resolve(reportDir, "npm-audit.json"), audit.stdout);
if (audit.status !== 0) {
  const report = JSON.parse(audit.stdout || "{}");
  throw new Error(report.metadata?.vulnerabilities?.total > 0
    ? "Dependency audit reported vulnerabilities."
    : "Dependency audit unavailable. Check runtime/reports/npm-audit.json and retry.");
}
const sbom = command(["sbom", "--sbom-format", "cyclonedx"], { capture: true });
if (sbom.status !== 0) throw new Error("SBOM generation failed.");
writeFileSync(resolve(reportDir, "sbom.cyclonedx.json"), sbom.stdout);
const result = {
  staging,
  cleanInstall: true,
  syntaxVerification: true,
  httpAndDomainTests: true,
  dependencyAudit: true,
  sbom: true,
  generatedAt: new Date().toISOString(),
};
writeFileSync(
  resolve(reportDir, "clean-release-report.json"),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result));
