import { crc32 } from "node:zlib";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { openStore } from "../src/store.js";
import {
  MAX_FILE_SIZE,
  scannerSettings,
  validateAttachment,
  createAttachmentService,
  scanWithClamAV,
} from "../src/attachments.js";

test("binary allowlist checks signatures, safe filenames, text validity and payload bounds", () => {
  assert.equal(
    validateAttachment("note.txt", Buffer.from("Synthetic note"), "text/plain"),
    "text/plain",
  );
  const pdf = Buffer.from(
    "%PDF-1.4\nxref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 1 >>\nstartxref\n9\n%%EOF",
  );
  assert.equal(
    validateAttachment("note.pdf", pdf, "application/pdf"),
    "application/pdf",
  );
  assert.throws(() =>
    validateAttachment(
      "note.pdf",
      Buffer.from("%PDF-1.4\nBroken\n%%EOF"),
      "application/pdf",
    ),
  );
  const png = readFileSync(new URL("../public/icon-192.png", import.meta.url));
  assert.equal(validateAttachment("a.png", png, "image/png"), "image/png");
  const wrongHeader = Buffer.from(png);
  wrongHeader.writeUInt32BE(0, 16);
  wrongHeader.writeUInt32BE(crc32(wrongHeader.subarray(12, 29)), 29);
  assert.throws(() => validateAttachment("x.png", wrongHeader, "image/png"));
  png[40] ^= 1;
  assert.throws(() => validateAttachment("a.png", png, "image/png"));
  assert.throws(() =>
    validateAttachment(
      "a.jpg",
      Buffer.from([255, 216, 255, 217]),
      "image/jpeg",
    ),
  );
  const jpg = Buffer.from(
    "ffd8ffc0000b080001000101011100ffda0008010100003f005affd9",
    "hex",
  );
  assert.equal(
    validateAttachment("photo.jpg", jpg, "image/jpeg"),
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
    assert.equal(service.target(user("patient"), "unknown", "id"), false);
    assert.equal(service.target(user("patient"), "message", null), false);
    s.run(
      "UPDATE attachments SET status='Scanning',scan_started=? WHERE id=?",
      Date.now(),
      pending.id,
    );
    await assert.rejects(service.scan(user("clinician"), pending.id), {
      status: 409,
    });
    s.run("UPDATE attachments SET scan_started=0 WHERE id=?", pending.id);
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
  assert.deepEqual(scannerSettings({}), { host: "127.0.0.1", port: 43310 });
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
        if (verdict === "split") {
          socket.write("stream: ");
          setTimeout(() => socket.end("OK\0"), 30);
        } else socket.end(verdict);
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const options = { host: "127.0.0.1", port: server.address().port };
  try {
    const originalHost = process.env.CLAMAV_HOST,
      originalPort = process.env.CLAMAV_PORT;
    try {
      process.env.CLAMAV_HOST = options.host;
      process.env.CLAMAV_PORT = String(options.port);
      assert.equal(await scanWithClamAV(expected), "Clean");
    } finally {
      if (originalHost === undefined) delete process.env.CLAMAV_HOST;
      else process.env.CLAMAV_HOST = originalHost;
      if (originalPort === undefined) delete process.env.CLAMAV_PORT;
      else process.env.CLAMAV_PORT = originalPort;
    }
    assert.equal(await scanWithClamAV(expected, options), "Clean");
    verdict = "stream: Eicar-Test-Signature FOUND\0";
    assert.equal(await scanWithClamAV(expected, options), "Rejected");
    verdict = "split";
    assert.equal(await scanWithClamAV(expected, options), "Clean");
    verdict = "x".repeat(4200);
    await assert.rejects(
      scanWithClamAV(expected, options),
      /Invalid scanner response/,
    );
    verdict = "stream: scan ERROR\0";
    await assert.rejects(scanWithClamAV(expected, options));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("image containers and PDF references must be complete", () => {
  const png = readFileSync(new URL("../public/icon-192.png", import.meta.url));
  assert.throws(() =>
    validateAttachment("x.png", png.subarray(0, -12), "image/png"),
  );
  assert.throws(() =>
    validateAttachment(
      "x.png",
      Buffer.concat([png, Buffer.from([0])]),
      "image/png",
    ),
  );
  for (const body of [
    "00000000",
    "ffffffff",
    "ffc00001",
    "ffc0000b080000000101011100",
  ]) {
    const bytes = Buffer.from("ffd8" + body + "ffd9", "hex");
    assert.throws(() => validateAttachment("x.jpg", bytes, "image/jpeg"));
  }
  for (const offset of [0, 999]) {
    assert.throws(() =>
      validateAttachment(
        "x.pdf",
        Buffer.from("%PDF-1.5\nxref\nstartxref\n" + offset + "\n%%EOF"),
        "application/pdf",
      ),
    );
  }
  const xref = Buffer.from(
    "%PDF-1.5\n3 0 obj\n<< /Type /XRef >>\nendobj\nstartxref\n9\n%%EOF",
  );
  assert.equal(
    validateAttachment("x.pdf", xref, "application/pdf"),
    "application/pdf",
  );
});
