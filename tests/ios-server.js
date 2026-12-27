import { createServer } from "node:http";
import { createApp } from "../src/server.js";

const app = createApp({ host: "127.0.0.1", port: 4310, demo: true, database: ":memory:" });

// The recovery test suspends the primary patient. Keep the ten clients independent of test order.
for (const n of [3, 4]) {
  app.store.run("INSERT INTO users VALUES(?,?,?,?,?)",
    `patient${n}`, `Synthetic Patient ${n}`, "patient", `patient${n}@example.invalid`, "northwood");
}

const batches = new Map();
createServer((req, res) => {
  const path = req.url.split("?")[0];
  if (path.startsWith("/action/") || path.startsWith("/app/")) {
    res.once("finish", () => console.log(req.method, path, res.statusCode));
  }
  // Drop only the marked WebKit navigation, including automatic network retries.
  if (req.method === "GET" && ["/app/overview", "/app/messages?with=clinician"].includes(req.url) &&
      req.headers["x-careplank-test"] === "disconnect") {
    req.socket.destroy();
    return;
  }
  const count = Number(req.url.match(/^\/app\/notifications\?clients=(5|10)$/)?.[1]);
  if (!count) return app.server.emit("request", req, res);

  // Release requests together so sequential visits cannot pass the concurrency check.
  if (!batches.has(count)) {
    const pending = new Set();
    const timer = setTimeout(() => {
      batches.delete(count);
      for (const item of pending) item.res.writeHead(504).end();
    }, 15000);
    batches.set(count, { pending, timer });
  }
  const { pending, timer } = batches.get(count);
  const item = { req, res };
  pending.add(item);
  res.once("close", () => pending.delete(item));
  if (pending.size === count) {
    clearTimeout(timer);
    batches.delete(count);
    for (const request of pending) app.server.emit("request", request.req, request.res);
  }
}).listen(app.port, app.host);
