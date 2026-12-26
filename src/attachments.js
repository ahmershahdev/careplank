import { crc32 } from "node:zlib";
import { createConnection } from "node:net";
import { randomUUID } from "node:crypto";
import { hash, now, Problem, requireValue } from "./store.js";

export const MAX_FILE_SIZE = 2 * 1024 * 1024;
const mimeTypes = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".txt": "text/plain",
};
const extension = (name) => name.slice(name.lastIndexOf(".")).toLowerCase();

// Structural checks reject incomplete containers. Only a separate clean scan permits download.
function validPng(bytes) {
  if (
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return false;
  let pixels = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + length + 12;
    if (
      end > bytes.length ||
      crc32(bytes.subarray(offset + 4, end - 4)) !== bytes.readUInt32BE(end - 4)
    )
      return false;
    const tag = bytes.toString("latin1", offset + 4, offset + 8);
    if (
      offset === 8 &&
      (tag !== "IHDR" ||
        length !== 13 ||
        !bytes.readUInt32BE(16) ||
        !bytes.readUInt32BE(20))
    )
      return false;
    if (tag === "IDAT" && length) pixels = true;
    if (tag === "IEND") return pixels && !length && end === bytes.length;
    offset = end;
  }
  return false;
}

function validJpeg(bytes) {
  if (
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes.at(-2) !== 255 ||
    bytes.at(-1) !== 217
  )
    return false;
  let frame = false;
  for (let offset = 2; offset + 4 <= bytes.length;) {
    if (bytes[offset++] !== 255) return false;
    while (bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (offset + 2 > bytes.length) return false;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length - 2) return false;
    if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker)) {
      if (
        length < 11 ||
        !bytes.readUInt16BE(offset + 3) ||
        !bytes.readUInt16BE(offset + 5)
      )
        return false;
      frame = true;
    }
    if (marker === 218)
      return frame && length >= 8 && offset + length < bytes.length - 2;
    offset += length;
  }
  return false;
}

function validPdf(bytes) {
  if (!/^%PDF-\d\.\d/.test(bytes.toString("latin1", 0, 8))) return false;
  const trailer = /startxref\s+(\d{1,10})\s+%%EOF\s*$/.exec(
    bytes.subarray(-1024).toString("latin1"),
  );
  if (!trailer) return false;
  const offset = Number(trailer[1]);
  if (offset < 8 || offset >= bytes.length) return false;
  // PDFs can use a classic cross-reference table or a cross-reference stream.
  const start = bytes.toString("latin1", offset, offset + 256);
  return (
    /^xref\s/.test(start) ||
    (/^\d+\s+\d+\s+obj\b/.test(start) && /\/Type\s*\/XRef\b/.test(start))
  );
}

export function validateAttachment(name, content, declaredType) {
  requireValue(
    typeof name === "string" &&
      /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,119}$/u.test(name) &&
      !name.includes(".."),
    400,
    "Use a safe file name.",
  );
  requireValue(
    Buffer.isBuffer(content) &&
      content.length > 0 &&
      content.length <= MAX_FILE_SIZE,
    413,
    "Files must be between 1 byte and 2 MB.",
  );
  const ext = extension(name),
    type = mimeTypes[ext];
  requireValue(
    type && declaredType === type,
    415,
    "Choose a PDF, PNG, JPEG or UTF-8 text file.",
  );
  let valid = false;
  if (ext === ".pdf") valid = validPdf(content);
  else if (ext === ".png") valid = validPng(content);
  else if (ext === ".jpg" || ext === ".jpeg") valid = validJpeg(content);
  else {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(content);
      valid = !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text);
    } catch {
      valid = false;
    }
  }
  requireValue(
    valid,
    415,
    "File contents do not match the selected file type.",
  );
  return type;
}

export function scannerSettings(env = process.env) {
  return {
    host: env.CLAMAV_HOST || "127.0.0.1",
    port: Number(env.CLAMAV_PORT || 43310),
  };
}
export function scanWithClamAV(
  content,
  {
    host = scannerSettings().host,
    port = scannerSettings().port,
    timeout = 12000,
  } = {},
) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let response = Buffer.alloc(0),
      settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    };
    const deadline = setTimeout(
      () => finish(new Error("Scanner deadline exceeded.")),
      timeout,
    );
    socket.setTimeout(timeout, () => finish(new Error("Scanner timed out.")));
    socket.on("error", (error) => finish(error));
    socket.on("connect", () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(content.length);
      socket.write("zINSTREAM\0");
      socket.write(size);
      socket.write(content);
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (chunk) => {
      response = Buffer.concat([response, chunk]);
      if (response.length > 4096) {
        finish(new Error("Invalid scanner response."));
        return;
      }
      const end = response.indexOf(0);
      if (end < 0) return;
      const result = response.subarray(0, end).toString("utf8");
      if (result === "stream: OK") finish(null, "Clean");
      else if (/^stream: .+ FOUND$/.test(result)) finish(null, "Rejected");
      else finish(new Error("Scanner did not return a clean result."));
    });
    socket.on("end", () => finish(new Error("Scanner disconnected.")));
    socket.on("close", () => finish(new Error("Scanner connection closed.")));
  });
}

export function createAttachmentService(store, scanner = scanWithClamAV) {
  const target = (user, kind, id, write = false) => {
    if (typeof id !== "string" || id.length > 100) return false;
    if (kind === "record") {
      const record = store.get(
        "SELECT id,patient_id,author FROM records WHERE id=?",
        id,
      );
      return (
        !!record &&
        store.canRecord(user, record.patient_id) &&
        (!write || record.author === user.id)
      );
    }
    if (kind === "message") {
      const message = store.get(
        "SELECT id,sender,recipient FROM messages WHERE id=?",
        id,
      );
      if (
        !message ||
        ![message.sender, message.recipient].includes(user.id) ||
        (write && message.sender !== user.id)
      )
        return false;
      return store.messageAccess(
        user,
        message.sender === user.id ? message.recipient : message.sender,
      );
    }
    return false;
  };
  const get = (id) => store.get("SELECT * FROM attachments WHERE id=?", id);
  const details = (row) => ({
    id: row.id,
    name: row.name,
    type: row.mime,
    size: row.size,
    status: row.status,
    created: row.created,
  });
  const active = new Set();
  async function scan(user, id) {
    requireValue(
      typeof id === "string" && id.length <= 100,
      400,
      "Invalid attachment identifier.",
    );
    const row = get(id);
    requireValue(
      row &&
        row.uploader === user.id &&
        target(user, row.kind, row.target_id, true),
      403,
      "Attachment access denied.",
    );
    if (row.status === "Clean" || row.status === "Rejected")
      return details(row);
    requireValue(
      active.size < 4 && !active.has(id),
      429,
      "The scanner is busy. Try again shortly.",
    );
    active.add(id);
    const lease = Date.now();
    const claimed = store.run(
      "UPDATE attachments SET status='Scanning',scan_started=? WHERE id=? AND (status='Pending' OR status='Scanning' AND scan_started<?)",
      lease,
      id,
      lease - 60_000,
    );
    if (claimed.changes !== 1) {
      active.delete(id);
      throw new Problem(409, "This attachment is already being scanned.");
    }
    try {
      const status = await scanner(Buffer.from(row.content));
      requireValue(
        ["Clean", "Rejected"].includes(status),
        503,
        "Invalid scanner result.",
      );
      store.tx(() => {
        const updated = store.run(
          "UPDATE attachments SET status=?,content=?,scanned=? WHERE id=? AND status='Scanning' AND scan_started=?",
          status,
          status === "Rejected" ? null : row.content,
          now(),
          id,
          lease,
        );
        if (updated.changes === 1)
          store.audit(user.id, "attachment." + status.toLowerCase(), id);
      });
    } catch {
      store.run(
        "UPDATE attachments SET status='Pending' WHERE id=? AND status='Scanning' AND scan_started=?",
        id,
        lease,
      );
    } finally {
      active.delete(id);
    }
    const completed = get(id);
    requireValue(completed, 409, "Attachment is no longer available.");
    return details(completed);
  }
  async function upload(user, { kind, id, name, type, content, requestId }) {
    requireValue(
      target(user, kind, id, true),
      403,
      "Attachment target access denied.",
    );
    requireValue(
      typeof requestId === "string" && /^[a-f0-9-]{36}$/.test(requestId),
      400,
      "Invalid upload request.",
    );
    const mime = validateAttachment(name, content, type),
      digest = hash(content);
    const attachmentId = store.tx(() => {
      const previous = store.get(
        "SELECT * FROM attachments WHERE uploader=? AND request_id=?",
        user.id,
        requestId,
      );
      if (previous) {
        requireValue(
          previous.digest === digest &&
            previous.target_id === id &&
            previous.kind === kind &&
            previous.name === name,
          409,
          "Upload request has already been used.",
        );
        return previous.id;
      }
      const quota = store.get(
        "SELECT COUNT(*) n,COALESCE(SUM(CASE WHEN status<>'Rejected' THEN size ELSE 0 END),0) bytes FROM attachments WHERE uploader=?",
        user.id,
      );
      requireValue(
        quota.n < 100 && quota.bytes + content.length <= 50 * 1024 * 1024,
        429,
        "Attachment quota reached.",
      );
      const attachmentId = randomUUID();
      store.run(
        "INSERT INTO attachments(id,kind,target_id,uploader,name,mime,size,digest,content,status,created,request_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        attachmentId,
        kind,
        id,
        user.id,
        name,
        mime,
        content.length,
        digest,
        content,
        "Pending",
        now(),
        requestId,
      );
      store.audit(user.id, "attachment.quarantine", attachmentId);
      return attachmentId;
    });
    return scan(user, attachmentId);
  }
  const download = (user, id) => {
    const row = get(id);
    requireValue(
      row && target(user, row.kind, row.target_id),
      403,
      "Attachment access denied.",
    );
    requireValue(
      row.status === "Clean" && row.content,
      409,
      "Attachment is not available for download.",
    );
    const content = Buffer.from(row.content);
    requireValue(
      hash(content) === row.digest,
      409,
      "Attachment integrity check failed.",
    );
    store.tx(() => store.audit(user.id, "attachment.download", id));
    return { ...details(row), content };
  };
  return { target, upload, scan, download };
}
