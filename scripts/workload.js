import assert from "node:assert/strict";
import { createApp } from "../src/server.js";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { mkdirSync, writeFileSync } from "node:fs";

const origin = "http://127.0.0.1:3000";
const roles = {
  patient: [
    "overview",
    "appointments",
    "providers",
    "messages",
    "records",
    "tasks",
    "sharing",
    "support",
    "profile",
  ],
  caregiver: [
    "overview",
    "appointments",
    "records",
    "tasks",
    "sharing",
    "support",
    "profile",
  ],
  clinician: [
    "overview",
    "appointments",
    "messages",
    "records",
    "tasks",
    "support",
    "profile",
  ],
  scheduler: [
    "overview",
    "appointments",
    "providers",
    "operations",
    "support",
    "profile",
  ],
  records: ["overview", "records", "support", "profile"],
  admin: ["overview", "operations", "audit", "support", "profile"],
};
const results = [];
async function scenario(name, run) {
  const app = createApp({
    database: ":memory:",
    demo: true,
    origin,
    attachmentScanner: async () => "Clean",
  });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const metrics = {
    latencies: [],
    statuses: {},
    started: performance.now(),
    cpu: process.cpuUsage(),
  };
  async function measured(path, options = {}) {
    const start = performance.now(),
      response = await fetch(base + path, { redirect: "manual", ...options });
    const body = await response.text();
    metrics.latencies.push(performance.now() - start);
    metrics.statuses[response.status] =
      (metrics.statuses[response.status] ?? 0) + 1;
    return { status: response.status, body, headers: response.headers };
  }
  async function client(id) {
    let cookie = "",
      csrf = "";
    async function request(path, options = {}) {
      const response = await measured(path, {
        ...options,
        headers: { ...(cookie ? { cookie } : {}), ...options.headers },
      });
      if (response.headers.get("set-cookie"))
        cookie = response.headers.get("set-cookie").split(";")[0];
      const match = response.body.match(/name="csrf" value="([^"]+)"/);
      if (match) csrf = match[1];
      return response;
    }
    await request("/login");
    const login = await request("/action/login", {
      method: "POST",
      headers: { origin, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf, id }),
    });
    assert.equal(login.status, 303);
    await request("/app/overview");
    return {
      request,
      post: (action, data) =>
        request("/action/" + action, {
          method: "POST",
          headers: {
            origin,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            csrf,
            request_id: randomUUID(),
            ...data,
          }),
        }),
    };
  }
  try {
    await run({ app, client, measured, metrics });
  } finally {
    const elapsed = performance.now() - metrics.started,
      sorted = metrics.latencies.sort((a, b) => a - b),
      cpu = process.cpuUsage(metrics.cpu);
    const p = (value) =>
      Number(sorted[Math.ceil(sorted.length * value) - 1].toFixed(2));
    const report = {
      name,
      requests: sorted.length,
      elapsedSeconds: Number((elapsed / 1000).toFixed(2)),
      throughput: Number((sorted.length / (elapsed / 1000)).toFixed(2)),
      statuses: metrics.statuses,
      p50Ms: p(0.5),
      p95Ms: p(0.95),
      p99Ms: p(0.99),
      cpuMs: Math.round((cpu.user + cpu.system) / 1000),
      heapMiB: Math.round(process.memoryUsage().heapUsed / 1048576),
      rssMiB: Math.round(process.memoryUsage().rss / 1048576),
    };
    results.push(report);
    console.log(JSON.stringify(report));
    await new Promise((resolve) => app.server.close(resolve));
  }
}
const accounts = [
  "patient",
  "caregiver",
  "clinician",
  "scheduler",
  "records",
  "admin",
  "patient2",
  "clinician2",
  "clinician3",
  "patient3",
];
for (const count of [5, 10])
  await scenario(
    `${count}-distinct-role-clients`,
    async ({ app, client, metrics }) => {
      app.store.run(
        "INSERT INTO users VALUES(?,?,?,?,?)",
        "patient3",
        "Synthetic Patient 3",
        "patient",
        "patient3@example.invalid",
        "northwood",
      );
      await Promise.all(
        accounts.slice(0, count).map(async (id) => {
          const c = await client(id),
            user = app.store.get("SELECT * FROM users WHERE id=?", id);
          for (const page of roles[user.role])
            assert.equal((await c.request("/app/" + page)).status, 200);
        }),
      );
      assert.equal(metrics.statuses[429], undefined);
    },
  );
await scenario(
  "10-distinct-patient-booking-barrier",
  async ({ app, client }) => {
    for (let n = 0; n < 10; n++)
      app.store.run(
        "INSERT INTO users VALUES(?,?,?,?,?)",
        `race-${n}`,
        `Race patient ${n}`,
        "patient",
        `race-${n}@example.invalid`,
        "northwood",
      );
    const clients = await Promise.all(
      Array.from({ length: 10 }, (_, n) => client(`race-${n}`)),
    );
    const replies = await Promise.all(
      clients.map((c) =>
        c.post("book", {
          id: "elias-5-9",
          reason: "Concurrent safe booking",
          mode: "Video",
        }),
      ),
    );
    assert.equal(replies.filter((r) => r.status === 303).length, 1);
    assert.equal(replies.filter((r) => r.status === 409).length, 9);
  },
);
await scenario("ramped-spike-and-overload", async ({ measured, metrics }) => {
  for (const count of [10, 20, 40, 80, 160])
    await Promise.all(Array.from({ length: count }, () => measured("/health")));
  assert.equal(metrics.statuses[200], 240);
  assert.equal(metrics.statuses[429], 70);
  await delay(61000);
  assert.equal((await measured("/health")).status, 200);
});
await scenario("two-minute-soak", async ({ client, metrics }) => {
  const clients = await Promise.all(
    accounts.slice(0, 6).map((id) => client(id)),
  );
  const start = performance.now();
  while (performance.now() - start < 120000) {
    await Promise.all(
      clients.map((c) =>
        c
          .request("/app/overview")
          .then((response) => assert.equal(response.status, 200)),
      ),
    );
    await delay(4000);
  }
  assert.equal(metrics.statuses[429], undefined);
});
mkdirSync("runtime/reports", { recursive: true });
writeFileSync(
  "runtime/reports/workload-report.json",
  JSON.stringify(results, null, 2),
);
