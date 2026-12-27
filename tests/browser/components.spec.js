import { test, expect } from "./coverage-fixture.js";
import { readFileSync } from "node:fs";
import instrument from "istanbul-lib-instrument";

const script = instrument
  .createInstrumenter({
    coverageGlobalScope: "window",
    coverageGlobalScopeFunc: false,
    compact: false,
  })
  .instrumentSync(readFileSync("public/app.js", "utf8"), "public/app.js");

test.setTimeout(90000);

async function mount(page, html, setup = () => {}) {
  await page.route("**/component", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto("/component");
  await page.evaluate(setup);
  await page.addScriptTag({ content: script });
}

test("upload retries preserve a random request ID on legacy WebViews", async ({
  page,
}) => {
  await mount(
    page,
    `<img><form class="attachment-upload"><input type=file>
    <button>Upload</button><span class="attachment-status"></span></form>
    <button class="attachment-retry">Retry</button>`,
    () => {
      Object.defineProperty(crypto, "randomUUID", { value: undefined });
      window.requests = [];
      window.fetch = async (url, options) => {
        requests.push(options.headers);
        if (requests.length === 4) throw new Error("offline");
        return new Response("", { status: 503 });
      };
    },
  );
  const ids = await page.evaluate(async () => {
    const input = document.querySelector("input");
    const upload = () =>
      input.form.dispatchEvent(new Event("submit", { cancelable: true }));
    upload();
    const transfer = new DataTransfer();
    transfer.items.add(new File(["sample"], "sample.bin"));
    input.files = transfer.files;
    upload();
    await Promise.resolve();
    upload();
    return requests.map((headers) => [
      headers["X-Request-Id"],
      headers["Content-Type"],
    ]);
  });
  expect(ids).toHaveLength(2);
  expect(ids[0][0]).toMatch(
    /^[a-f0-9]{8}-[a-f0-9]{4}-4...-[89ab]...-[a-f0-9]{12}$/,
  );
  expect(ids[0][1]).toBe("application/octet-stream");
  expect(ids[1]).toEqual(ids[0]);
  await expect(page.locator(".attachment-status")).toContainText("503");
  const retry = page.locator(".attachment-retry");
  await retry.click();
  await expect(retry).toContainText("Retry failed");
  await retry.click();
  await expect(retry).toContainText("Scanner unavailable");
  for (const selector of ["img", "form"]) {
    expect(
      await page
        .locator(selector)
        .evaluate((node) =>
          node.dispatchEvent(
            new Event("contextmenu", { bubbles: true, cancelable: true }),
          ),
        ),
    ).toBe(selector === "form");
  }
});

test("record import rejects invalid text and keeps an existing title", async ({
  page,
}) => {
  await mount(
    page,
    `<form><input type=file id=record-import><input name=title value=Original>
    <textarea name=content></textarea><span id=import-status></span></form>
    <form><input id=account-password autocomplete=new-password>
    <div class=password-strength><span id=strength-label></span><span id=strength-hint></span></div></form>`,
  );
  const file = page.locator("#record-import");
  await file.dispatchEvent("change");
  for (const content of ["  ", "a".repeat(12001), "a\0b", "Valid"]) {
    await page
      .locator("#import-status")
      .evaluate((node) => (node.textContent = ""));
    await file.setInputFiles({
      name: "note.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(content),
    });
    await expect(page.locator("#import-status")).toContainText(
      content === "Valid" ? "Text imported" : "Import failed",
    );
  }
  await expect(page.locator("[name=title]")).toHaveValue("Original");
  await expect(page.locator("textarea")).toHaveValue("Valid");
  await page.locator("#account-password").fill("long sample with no estimator");
  await expect(page.locator("#strength-hint")).toHaveText(
    "Estimate unavailable.",
  );
});

const challenge = (version, width) => `<form method=post>
  <div class=captcha-area style="width:${width}px" data-captcha-version="${version}">
  <div id=captcha-widget></div><input name=captcha_token><span id=captcha-status></span>
  </div><button type=submit>Verify</button></form>`;

for (const [version, width, theme, size] of [
  ["v2", 310, "light", "normal"],
  ["v2", 280, "dark", "compact"],
  ["v3", 320, "system", "invisible"],
]) {
  test(`challenge ${version} ${size} handles expiry and concurrent submits`, async ({
    page,
  }) => {
    await page.addInitScript(
      (mode) => localStorage.setItem("careplank-theme", mode),
      theme,
    );
    await mount(page, challenge(version, width), () => {
      window.submissions = [];
      window.grecaptcha = {
        ready: (done) => done(),
        render: (_, options) => {
          window.widget = options;
          return 0;
        },
        getResponse: () => window.result,
        execute: async () => {
          if (!window.result) throw new Error();
          return window.result;
        },
      };
      document.addEventListener("submit", (event) => {
        if (!event.defaultPrevented)
          submissions.push(event.target.elements.captcha_token.value);
        event.preventDefault();
      });
    });
    expect(await page.evaluate(() => widget.size)).toBe(size);
    expect(await page.evaluate(() => widget.theme)).toBe(
      theme === "dark" ? "dark" : "light",
    );
    const token = page.locator("[name=captcha_token]");
    await page.evaluate(() => widget.callback("test"));
    await expect(token).toHaveValue("test");
    await page.evaluate(() => widget["expired-callback"]());
    await expect(token).toHaveValue("");
    await page.evaluate(() => widget["error-callback"]());
    await expect(page.locator("#captcha-status")).toContainText("retry");
    await page.evaluate(() => {
      const form = document.forms[0];
      form.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
      form.requestSubmit();
    });
    await expect(page.locator("#captcha-status")).toContainText(
      version === "v3" ? "failed" : "Complete human",
    );
    await page.evaluate(() => {
      window.result = "synthetic";
    });
    await page.locator("button").click();
    await expect
      .poll(() => page.evaluate(() => submissions))
      .toEqual(["synthetic"]);
  });
}

for (const failure of ["timeout", "missing widget"]) {
  test("challenge fails closed on " + failure, async ({ page }) => {
    await page.clock.install();
    if (failure === "missing widget")
      await page.addInitScript(() => {
        window.grecaptcha = {
          ready: (done) => done(),
          render: () => undefined,
        };
      });
    await mount(page, challenge("v2", 320));
    await page.clock.fastForward(11000);
    await page.evaluate(() => document.forms[0].requestSubmit());
    await expect(page.locator("#captcha-status")).toContainText("Refresh");
    await expect(page.locator("button")).toBeEnabled();
  });
}

test("timers tolerate independent expiry and resend forms", async ({
  page,
}) => {
  await page.clock.install();
  await mount(
    page,
    '<form><span data-expiry-seconds="1"><strong></strong></span><button type=submit></button></form>',
  );
  await page.clock.runFor(3000);
  await expect(page.locator("button")).toBeDisabled();
  await expect(page.locator("span")).toContainText("expired");
});

test("resend stays disabled during submission", async ({ page }) => {
  await page.clock.install();
  await mount(
    page,
    '<button data-resend-seconds="1" aria-busy="true" disabled>Sending</button>',
  );
  await page.clock.runFor(2000);
  await expect(page.locator("button")).toHaveText("Sending");
  await page
    .locator("button")
    .evaluate((node) => node.removeAttribute("aria-busy"));
  await page.clock.runFor(1000);
  await expect(page.locator("button")).toBeEnabled();
});

test("menu boundaries, confirm cancellation and restored history", async ({
  page,
}) => {
  await mount(
    page,
    `<button id=menu-toggle>Menu</button><div id=sidebar><button class="nav-item active">Active</button></div>
    <details class=tour-menu><summary>Tour</summary><button>Item</button></details>
    <form class=confirm-form method=post><button type=submit>Submit</button></form>
    <div id=people><input><button data-filter=suspended>Suspended</button><span aria-live=polite></span></div>
    <div data-role=patient data-suspended=false><span class=list-row>Demo</span></div>`,
  );
  const menu = page.locator("#menu-toggle");
  await menu.click();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await page.locator("#sidebar button").click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.locator("summary").click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.focus();
  await expect(page.locator("details")).not.toHaveAttribute("open", "");
  await page.locator("[data-filter]").click();
  await expect(page.locator("[aria-live]")).toContainText("No matches");
  for (const allow of [false, true]) {
    page.once("dialog", (dialog) =>
      allow ? dialog.accept() : dialog.dismiss(),
    );
    expect(
      await page.evaluate(() =>
        document.forms[0].dispatchEvent(
          new SubmitEvent("submit", { cancelable: true }),
        ),
      ),
    ).toBe(allow);
  }
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    }),
  ]);
  await page.evaluate(
    () =>
      (window.__coverage__ = JSON.parse(
        sessionStorage.getItem("__careplank_test_coverage"),
      )),
  );
  await expect
    .poll(() =>
      page.evaluate(() => performance.getEntriesByType("navigation")[0].type),
    )
    .toBe("reload");
});

test("cancelled pointer capture, reduced motion and interrupted scrolling", async ({
  page,
}) => {
  await mount(
    page,
    `<button id=theme-toggle><span class=switch-cord>Theme</span></button>
    <div class=diorama style="height:100px"></div><div style="height:3000px"></div>
    <button class=back-top>Top</button>`,
    () => {
      delete Navigator.prototype.serviceWorker;
    },
  );
  const toggle = page.locator("#theme-toggle");
  await toggle.dispatchEvent("pointerdown", { isPrimary: false });
  await toggle.dispatchEvent("pointerup", { pointerId: 42 });
  await toggle.hover();
  await page.mouse.down();
  await toggle.dispatchEvent("lostpointercapture", { pointerId: 1 });
  await page.mouse.move(500, 15);
  await page.mouse.up();
  await expect(toggle).toHaveAttribute("data-dark", "false");
  const scene = page.locator(".diorama");
  await scene.dispatchEvent("pointermove", { pointerType: "touch" });
  await scene.hover();
  await expect
    .poll(() => scene.evaluate((el) => el.style.getPropertyValue("--turn")))
    .toContain("deg");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await toggle.hover();
  await page.mouse.down();
  await page.mouse.move(25, 72);
  await page.mouse.up();
  await expect(toggle).toHaveAttribute("data-dark", "true");
  await page.mouse.move(600, 450);
  await expect
    .poll(() => scene.evaluate((el) => el.style.getPropertyValue("--turn")))
    .toBe("");
  await page.evaluate(() => {
    window.scrollTo(0, 800);
    const button = document.querySelector(".back-top");
    button.click();
    button.click();
    window.dispatchEvent(new WheelEvent("wheel"));
  });
  await expect(page.locator(".back-top")).not.toHaveClass(/dispensing/);
  expect(await page.evaluate(() => scrollY)).toBe(800);
});

test("guide deep links tolerate missing targets and empty initial panels", async ({
  page,
}) => {
  await mount(
    page,
    `<div class=guide><details id=guide-main><summary>Open</summary>
    <div class=guide-answer></div></details></div><a href="#guide-missing">Other</a>`,
  );
  await page.evaluate(() => (location.hash = "#guide-main"));
  await expect(page.locator("details")).toHaveAttribute("open", "");
  await page.locator("summary").click();
  await expect(page.locator("details")).not.toHaveAttribute("open", "");
  await page.locator("a").click();
  await expect(page).toHaveURL(/guide-missing/);
});

test("waiting room handles stale replies, permission errors and lost peers", async ({
  page,
}) => {
  await mount(
    page,
    `<div id=call-room data-role=patient data-id=sample>
    <div id=patient-ready><span class=badge></span></div>
    <div id=clinician-ready><span class=badge></span></div>
    <button id=connect-call>Join</button><button id=camera-toggle>Preview</button>
    <video id=local-video></video><video id=remote-video></video>
    <span id=video-placeholder></span><span id=remote-placeholder></span>
    <p id=media-status></p></div>`,
    () => {
      window.setInterval = (fn) => {
        window.pollRoom = fn;
        return 1;
      };
      window.room = {
        patientReady: true,
        clinicianReady: true,
        signal: { generation: "first", offer: "offer" },
      };
      window.fetch = async (url) => {
        if (url.endsWith("/signal"))
          return new Response(null, {
            status: window.rejectSignal ? 403 : 200,
          });
        if (window.offline) return new Response(null, { status: 503 });
        if (window.defer) {
          window.defer = false;
          return new Promise((resolve) => {
            window.release = () => resolve(Response.json({ ended: true }));
          });
        }
        return Response.json(room);
      };
      Object.defineProperty(navigator, "mediaDevices", { value: {} });
      window.RTCPeerConnection = class {
        constructor() {
          window.connection = this;
        }
        iceGatheringState = "complete";
        close() {
          this.closed = true;
        }
        async createAnswer() {
          return { sdp: "sample" };
        }
        async setLocalDescription(answer) {
          this.localDescription = answer;
        }
        async setRemoteDescription(offer) {
          this.remoteDescription = offer;
        }
      };
    },
  );
  const status = page.locator("#media-status");
  const connect = page.locator("#connect-call");
  await page.locator("#camera-toggle").click();
  await expect(status).toContainText("secure browser");
  await connect.click();
  await expect(status).toContainText("Calls require");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await connect.click();
  await expect(status).toContainText("permission was denied");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
    room.patientReady = false;
  });
  await connect.click();
  await expect(status).toContainText("confirm readiness");
  await page.evaluate(async () => {
    room.patientReady = true;
    await pollRoom();
    room.signal.offer = null;
  });
  await connect.click();
  await expect(status).toContainText("Wait for the clinician");
  await page.evaluate(async () => {
    room.signal.offer = "new";
    window.rejectSignal = true;
    await pollRoom();
  });
  await connect.click();
  await expect(status).toContainText("negotiated");
  await page.evaluate(async () => {
    window.rejectSignal = false;
    window.defer = true;
    window.pending = pollRoom();
    await pollRoom();
  });
  await connect.click();
  await expect(status).toContainText("Connecting");
  await page.evaluate(async () => {
    release();
    await pending;
    document.querySelector("#connect-call").dispatchEvent(new Event("click"));
    const video = document.querySelector("#remote-video");
    video.play = () => Promise.reject(new DOMException("Blocked"));
    connection.ontrack({ streams: [new MediaStream()] });
  });
  await expect(status).toContainText("Tap the remote video");
  await page.evaluate(async () => {
    const video = document.querySelector("#remote-video");
    let rejectPlayback;
    video.play = () => new Promise((_, reject) => (rejectPlayback = reject));
    connection.ontrack({ streams: [new MediaStream()] });
    room.signal.generation = "second";
    await pollRoom();
    rejectPlayback(new DOMException("Disconnected"));
  });
  await expect(status).toContainText("new call");
  await page.evaluate(() => {
    connection.ontrack({ streams: [] });
    connection.onconnectionstatechange();
  });
  await expect(status).toContainText("new call");
  await connect.click();
  await expect(status).toContainText("Connecting to the clinician");
  await page.evaluate(() => {
    connection.connectionState = "failed";
    connection.onconnectionstatechange();
  });
  await expect(status).toContainText("connection failed");
  await page.evaluate(() => pollRoom());
  await connect.click();
  await expect(status).toContainText("Connecting to the clinician");
  await page.evaluate(async () => {
    window.offline = true;
    await pollRoom();
    await pollRoom();
  });
  await expect(status).toContainText("Reconnecting");
  expect(await page.evaluate(() => connection.closed)).toBe(true);
  await page.evaluate(() => {
    window.offline = false;
    return pollRoom();
  });
  await expect(connect).toBeEnabled();
  for (const selector of ["#camera-toggle", "#connect-call"]) {
    await page.evaluate(() => {
      window.stopped = false;
      window.grant = null;
      navigator.mediaDevices.getUserMedia = () =>
        new Promise((resolve) => {
          window.grant = () => resolve({
            getTracks: () => [{ stop: () => (window.stopped = true) }],
          });
        });
    });
    await page.locator(selector).click();
    await page.waitForFunction(() => !!window.grant);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      window.grant();
    });
    await page.waitForFunction(() => window.stopped);
    await expect(page.locator("#local-video")).toBeHidden();
    await expect(connect).toBeEnabled();
  }
  await page.evaluate(() => {
    window.defer = true;
    document.querySelector("#connect-call").click();
    window.dispatchEvent(new Event("pagehide"));
    window.release();
  });
  await expect(status).toContainText("consultation has ended");
});
