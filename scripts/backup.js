import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const source = resolve(process.env.DATABASE_PATH ?? "runtime/careplank.sqlite");
const target = process.argv[2] && resolve(process.argv[2]);
if (!target || !existsSync(source) || existsSync(target)) {
  console.error(
    "Provide a new snapshot file path and verify that the source database exists.",
  );
  process.exit(1);
}
mkdirSync(dirname(target), { recursive: true });
const db = new DatabaseSync(source, { readOnly: true });
try {
  db.exec("PRAGMA busy_timeout=5000");
  db.prepare("VACUUM INTO ?").run(target);
  console.log(`Snapshot created: ${target}`);
} finally {
  db.close();
}
