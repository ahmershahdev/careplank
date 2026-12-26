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
  if (ext === ".pdf")
    valid =
      content.subarray(0, 5).toString("ascii") === "%PDF-" &&
      /%%EOF\s*$/.test(content.subarray(-1024).toString("latin1"));
  else if (ext === ".png")
    valid =
      content.length >= 45 &&
      content
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      content.subarray(-8, -4).toString("ascii") === "IEND";
  else if (ext === ".jpg" || ext === ".jpeg")
    valid =
      content.length >= 4 &&
      content[0] === 255 &&
      content[1] === 216 &&
      content.at(-2) === 255 &&
      content.at(-1) === 217;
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

export function scanWithClamAV(
  content,
  {
    host = process.env.CLAMAV_HOST || "127.0.0.1",
    port = Number(process.env.CLAMAV_PORT || 43310),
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
