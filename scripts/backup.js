import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, lstatSync } from "node:fs";
import { resolve } from "node:path";

const source = resolve(process.env.DATABASE_PATH ?? "runtime/careplank.sqlite");
const name = process.argv[2]?.replace(/^runtime[\\/]/, "");
if (
  !name ||
  !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,110}\.sqlite$/.test(name) ||
  !existsSync(source)
) {
  console.error(
    "Provide a new runtime/<name>.sqlite file and an existing database.",
  );
  process.exit(1);
}
const directory = resolve("runtime");
mkdirSync(directory, { recursive: true });
const target = resolve(directory, name);
if (
  lstatSync(directory).isSymbolicLink() ||
  lstatSync(target, { throwIfNoEntry: false })
) {
  console.error("Choose a new snapshot in the local runtime directory.");
  process.exit(1);
}
const db = new DatabaseSync(source, { readOnly: true });
try {
  db.exec("PRAGMA busy_timeout=5000");
  db.prepare("VACUUM INTO ?").run(target);
  console.log(`Snapshot created: ${target}`);
} finally {
  db.close();
}
