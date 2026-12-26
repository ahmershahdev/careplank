import { createApp } from "../src/server.js";
import { performance } from "node:perf_hooks";

const origin = "http://127.0.0.1:3000";
async function workload(users, iterations) {
  const app = createApp({ database: ":memory:", demo: true, origin });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const latencies = [],
    statuses = {};
  const started = performance.now();
  try {
    await Promise.all(
      Array.from({ length: users }, async (_, i) => {
        const login = await fetch(base + "/login");
        const csrf = (await login.text()).match(
          /name="csrf" value="([^"]+)"/,
        )[1];
        const cookie = login.headers.get("set-cookie").split(";")[0];
        const response = await fetch(base + "/action/login", {
          method: "POST",
          redirect: "manual",
          headers: {
            cookie,
            origin,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            csrf,
            id: i % 2 ? "patient" : "patient2",
          }),
        });
        const session = response.headers.get("set-cookie").split(";")[0];
        for (let n = 0; n < iterations; n++) {
          const start = performance.now();
          const result = await fetch(
            base +
              ["/app/overview", "/app/appointments", "/app/providers"][n % 3],
            { headers: { cookie: session } },
          );
          await result.arrayBuffer();
          latencies.push(performance.now() - start);
          statuses[result.status] = (statuses[result.status] ?? 0) + 1;
        }
      }),
    );
    latencies.sort((a, b) => a - b);
    const percentile = (p) =>
      Number(latencies[Math.ceil(latencies.length * p) - 1].toFixed(2));
    console.log(
      JSON.stringify({
        users,
        requests: latencies.length,
        elapsedMs: Math.round(performance.now() - started),
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        p99Ms: percentile(0.99),
        statuses,
        heapMiB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      }),
    );
    if (users * iterations <= 200 && statuses[200] !== users * iterations)
      process.exitCode = 1;
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
  }
}
await workload(5, 15);
await workload(10, 15);
await workload(10, 30);
