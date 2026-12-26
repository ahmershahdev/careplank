import { dockerExecutable } from "./docker-executable.js";
import {
  cpSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { basename, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const reports = resolve("runtime/reports");
mkdirSync(reports, { recursive: true });
const source = resolve("runtime/security-source-" + Date.now());
mkdirSync(source, { recursive: true });
for (const name of [
  "src",
  "public",
  "tests",
  "scripts",
  "android",
  "ios",
  "package.json",
  "package-lock.json",
  "Dockerfile",
  "compose.yaml",
  ".github",
  ".env.example",
])
  if (existsSync(name))
    cpSync(resolve(name), resolve(source, name), {
      recursive: true,
      filter: (path) =>
        !["build", "node_modules", "Pods", ".gradle", "runtime"].includes(
          basename(path),
        ),
    });
const gitleaks =
  "zricethezav/gitleaks@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f";
const trivy =
  "aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36";
function docker(args) {
  const result = spawnSync(dockerExecutable(), args, {
    encoding: "utf8",
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  return result.status;
}
const sourceMount = `type=bind,source=${source},target=/source,readonly`,
  reportMount = `type=bind,source=${reports},target=/reports`;
const secrets = docker([
  "run",
  "--rm",
  "--network",
  "none",
  "--mount",
  sourceMount,
  "--mount",
  reportMount,
  gitleaks,
  "dir",
  "/source",
  "--redact",
  "--no-banner",
  "--report-format",
  "json",
  "--report-path",
  "/reports/gitleaks.json",
]);
if (secrets !== 0) {
  console.log("Source secret scan returned nonzero; findings require review.");
  process.exitCode = 1;
}
const imageTar = resolve(reports, "careplank-image.tar");
const sourceOnly = process.argv.includes("--source-only");
if (
  !sourceOnly &&
  docker(["save", "--output", imageTar, "careplank:local"]) !== 0
)
  throw new Error("Container image export failed.");
let scan = null;
if (!sourceOnly) {
  const containerName = "careplank-trivy-" + Date.now();
  const created = docker([
    "create",
    "--name",
    containerName,
    "--mount",
    reportMount,
    "--mount",
    "type=volume,source=careplank-trivy-cache,target=/root/.cache/trivy",
    trivy,
    "image",
    "--input",
    "/root/careplank-image.tar",
    "--scanners",
    "vuln",
    "--no-progress",
    ...(process.argv.includes("--cached-db") ? ["--skip-db-update"] : []),
    "--format",
    "json",
    "--output",
    "/reports/trivy-image.json",
    "--timeout",
    "5m",
  ]);
  if (created !== 0) throw new Error("Container scanner creation failed.");
  try {
    if (
      docker(["cp", imageTar, containerName + ":/root/careplank-image.tar"]) !==
      0
    )
      throw new Error("Container image could not be copied for scanning.");
    scan = docker(["start", "-a", containerName]);
  } finally {
    docker(["rm", "-f", containerName]);
  }
}
if (scan !== null && scan !== 0) {
  console.log("Container scanner unavailable or failed.");
  process.exitCode = 1;
}
const summary = { sourceScanExit: secrets, containerScanExit: scan };
if (existsSync(resolve(reports, "gitleaks.json")))
  summary.sourceFindings = (
    JSON.parse(
      readFileSync(resolve(reports, "gitleaks.json"), "utf8") || "[]",
    ) ?? []
  ).length;
if (
  !sourceOnly &&
  scan === 0 &&
  existsSync(resolve(reports, "trivy-image.json"))
) {
  const report = JSON.parse(
    readFileSync(resolve(reports, "trivy-image.json"), "utf8"),
  );
  summary.containerVulnerabilities = {};
  for (const result of report.Results ?? [])
    for (const entry of result.Vulnerabilities ?? [])
      summary.containerVulnerabilities[entry.Severity] =
        (summary.containerVulnerabilities[entry.Severity] ?? 0) + 1;
}
if (
  summary.containerVulnerabilities?.CRITICAL ||
  summary.containerVulnerabilities?.HIGH
) {
  console.log("High or critical container vulnerabilities require review.");
  process.exitCode = 1;
}
writeFileSync(
  resolve(
    reports,
    sourceOnly ? "source-security-summary.json" : "security-summary.json",
  ),
  JSON.stringify(summary, null, 2),
);
console.log(JSON.stringify(summary));
