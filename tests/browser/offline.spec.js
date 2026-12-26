import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import instrument from "istanbul-lib-instrument";

test("service worker forwards only GET navigations and never caches private responses", async ({}, info) => {
  const listeners = {};
  const self = {
    addEventListener(type, callback) {
      listeners[type] = callback;
    },
    skipWaiting: () => "installed",
    clients: { claim: () => "active" },
  };
  const source = instrument
    .createInstrumenter({
      coverageGlobalScope: "self",
      coverageGlobalScopeFunc: false,
    })
    .instrumentSync(readFileSync("public/sw.js", "utf8"), "public/sw.js");
  const online = new Response("synthetic");
  runInNewContext(source, {
    self,
    Response,
    fetch: ({ offline }) =>
      offline
        ? Promise.reject(new Error("Network offline"))
        : Promise.resolve(online),
  });
  expect(listeners.install()).toBe("installed");
  listeners.activate({ waitUntil: (value) => expect(value).toBe("active") });
  function request(mode, method, offline = false) {
    let response;
    listeners.fetch({
      request: { mode, method, offline },
      respondWith: (result) => {
        response = result;
      },
    });
    return response;
  }
  expect(request("cors", "GET")).toBeUndefined();
  expect(request("navigate", "POST")).toBeUndefined();
  expect(await request("navigate", "GET")).toBe(online);
  const fallback = await request("navigate", "GET", true);
  expect(fallback.status).toBe(503);
  expect(fallback.headers.get("Cache-Control")).toBe("no-store");
  expect(await fallback.text()).not.toContain("synthetic");
  mkdirSync(info.outputDir, { recursive: true });
  writeFileSync(
    info.outputPath("worker.coverage.json"),
    JSON.stringify(self.__coverage__),
  );
});
