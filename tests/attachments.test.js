import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { openStore } from "../src/store.js";
import {
  MAX_FILE_SIZE,
  validateAttachment,
  createAttachmentService,
  scanWithClamAV,
} from "../src/attachments.js";

test("binary allowlist checks signatures, safe filenames, text validity and payload bounds", () => {
  assert.equal(
    validateAttachment("note.txt", Buffer.from("Synthetic note"), "text/plain"),
    "text/plain",
  );
  assert.equal(
    validateAttachment(
      "note.pdf",
      Buffer.from("%PDF-1.4\nSynthetic\n%%EOF"),
      "application/pdf",
    ),
    "application/pdf",
  );
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    Buffer.alloc(28),
    Buffer.from("IEND"),
    Buffer.alloc(4),
    Buffer.alloc(5),
  ]);
  const validPng = Buffer.concat([
    png.subarray(0, 36),
    Buffer.alloc(5),
    Buffer.from("IEND"),
    Buffer.alloc(4),
  ]);
  assert.equal(validateAttachment("a.png", validPng, "image/png"), "image/png");
  assert.equal(
    validateAttachment(
      "a.jpg",
      Buffer.from([255, 216, 255, 217]),
      "image/jpeg",
    ),
    "image/jpeg",
  );
  for (const name of ["../a.txt", "a.txt:stream", "a..txt", "a.exe", "/a.txt"])
    assert.throws(() =>
      validateAttachment(name, Buffer.from("note"), "text/plain"),
    );
  assert.throws(() =>
    validateAttachment("a.txt", Buffer.alloc(MAX_FILE_SIZE + 1), "text/plain"),
  );
  assert.throws(() =>
    validateAttachment("a.txt", Buffer.from([0]), "text/plain"),
  );
  assert.throws(() =>
    validateAttachment("a.txt", Buffer.from([255]), "text/plain"),
  );
  assert.throws(() =>
    validateAttachment("a.pdf", Buffer.from("fake"), "application/pdf"),
  );
  assert.throws(() =>
    validateAttachment("a.png", Buffer.from("fake"), "image/png"),
  );
  assert.throws(() =>
    validateAttachment("a.jpg", Buffer.from("fake"), "image/jpeg"),
  );
});
test("quarantine, scanner outages, retry, malware rejection, ownership and revocation", async () => {
  const s = openStore(":memory:");
  s.seed();
  const user = (id) => s.get("SELECT * FROM users WHERE id=?", id);
  let verdict = "offline";
  const service = createAttachmentService(s, async () => {
    if (verdict === "offline") throw new Error("Unavailable");
    return verdict;
  });
  const data = {
    kind: "record",
    id: "record-1",
    name: "note.txt",
    type: "text/plain",
    content: Buffer.from("Synthetic document"),
    requestId: randomUUID(),
  };
  try {
    await assert.rejects(service.upload(user("patient2"), data));
    await assert.rejects(service.upload(user("patient"), data));
    const pending = await service.upload(user("clinician"), data);
    assert.equal(pending.status, "Pending");
    assert.throws(() => service.download(user("patient"), pending.id));
    verdict = "Clean";
    const clean = await service.scan(user("clinician"), pending.id);
    assert.equal(clean.status, "Clean");
    assert.equal(
      service.download(user("patient"), clean.id).content.toString(),
      "Synthetic document",
    );
    assert.equal(service.download(user("caregiver"), clean.id).status, "Clean");
    assert.throws(() => service.download(user("patient2"), clean.id));
    s.mutate(user("patient"), "revoke", {
      id: "grant-1",
      request_id: randomUUID(),
    });
    assert.throws(() => service.download(user("caregiver"), clean.id));
    assert.equal((await service.upload(user("clinician"), data)).id, clean.id);
    await assert.rejects(
      service.upload(user("clinician"), { ...data, name: "different.txt" }),
    );
    verdict = "Rejected";
    const rejected = await service.upload(user("clinician"), {
      ...data,
      requestId: randomUUID(),
    });
    assert.equal(rejected.status, "Rejected");
    assert.equal(
      s.get("SELECT content FROM attachments WHERE id=?", rejected.id).content,
      null,
    );
    assert.throws(() => service.download(user("patient"), rejected.id));
    verdict = "Clean";
    const message = await service.upload(user("clinician"), {
      ...data,
      kind: "message",
      id: "msg-1",
      requestId: randomUUID(),
    });
    assert.equal(service.download(user("patient"), message.id).status, "Clean");
    assert.throws(() => service.download(user("caregiver"), message.id));
    s.run(
      "UPDATE attachments SET content=? WHERE id=?",
      Buffer.from("corrupt"),
      clean.id,
    );
    assert.throws(() => service.download(user("patient"), clean.id));
  } finally {
    s.db.close();
  }
});
test("ClamD client sends framed INSTREAM bytes, accepts only clean or rejected answers", async () => {
  let verdict = "stream: OK\0";
  const expected = Buffer.from("test");
  const server = createServer((socket) => {
    let bytes = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      bytes = Buffer.concat([bytes, chunk]);
      if (bytes.length >= 10 + 4 + expected.length + 4) {
        assert.equal(bytes.subarray(0, 10).toString(), "zINSTREAM\0");
        assert.equal(bytes.readUInt32BE(10), expected.length);
        assert.deepEqual(bytes.subarray(14, 18), expected);
        socket.end(verdict);
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const options = { host: "127.0.0.1", port: server.address().port };
  try {
    assert.equal(await scanWithClamAV(expected, options), "Clean");
    verdict = "stream: Eicar-Test-Signature FOUND\0";
    assert.equal(await scanWithClamAV(expected, options), "Rejected");
    verdict = "stream: scan ERROR\0";
    await assert.rejects(scanWithClamAV(expected, options));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
