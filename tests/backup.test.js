import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

test("backup creates a new local SQLite snapshot and refuses replacement", () => {
  const cwd = mkdtempSync(join(tmpdir(), "careplank-backup-"));
  const source = join(cwd, "source.sqlite");
  const script = fileURLToPath(new URL("../scripts/backup.js", import.meta.url));
  const run = (name) =>
    spawnSync(process.execPath, [script, name], {
      cwd,
      env: { ...process.env, DATABASE_PATH: source },
    }).status;
  try {
    const db = new DatabaseSync(source);
    db.exec("CREATE TABLE sample AS SELECT 42 AS value");
    db.close();
    assert.equal(run("runtime/check.sqlite"), 0);
    assert.equal(run("runtime/check.sqlite"), 1);
    assert.equal(run("invalid.txt"), 1);
    const copy = new DatabaseSync(join(cwd, "runtime", "check.sqlite"), {
      readOnly: true,
    });
    try {
      assert.equal(copy.prepare("SELECT value FROM sample").get().value, 42);
    } finally {
      copy.close();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
