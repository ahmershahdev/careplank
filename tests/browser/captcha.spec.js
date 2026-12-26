import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createApp } from "../../src/server.js";
import { captchaSettings } from "../../src/auth.js";

test("offline adaptive reCAPTCHA requires a checkbox after a low score", async ({
  page,
}) => {
  test.setTimeout(90000);
  const captcha = captchaSettings({
    RECAPTCHA_MODE: "adaptive",
    RECAPTCHA_V2_SITE_KEY: "test-v2",
    RECAPTCHA_V2_SECRET_KEY: randomUUID(),
    RECAPTCHA_V3_SITE_KEY: "test-v3",
    RECAPTCHA_V3_SECRET_KEY: randomUUID(),
  });
  const requests = [];
  const app = createApp({
    database: ":memory:",
    host: "127.0.0.1",
    port: 4176,
    origin: "http://127.0.0.1:4176",
    demo: true,
    captcha,
    captchaFetch: async (_url, { body }) => {
      const token = body.get("response");
      requests.push(token);
      return Response.json({
        success: token === "forgot_password" || token === "checked",
        hostname: "127.0.0.1",
        challenge_ts: new Date().toISOString(),
        action: token,
        score: 0.1,
      });
    },
  });
  await new Promise((resolve) =>
    app.server.listen(app.port, "127.0.0.1", resolve),
  );
  const origin = "http://127.0.0.1:" + app.server.address().port;
  try {
    await page.route("https://www.google.com/recaptcha/api.js**", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `let checked=false;
      window.grecaptcha={
        ready(callback){callback()},
        render(id,options){
          const target=document.getElementById(id);
          target.dataset.size=options.size;
          if(options.size!=="invisible"){
            const input=document.createElement("input");
            input.type="checkbox";
            input.onchange=()=>{checked=input.checked;options.callback(checked?"checked":"")};
            target.append(input);
          }
          return 0;
        },
        execute(_id,{action}){return Promise.resolve(action)},
        getResponse(){return checked?"checked":""}
      };`,
      }),
    );
    await page.setViewportSize({ width: 320, height: 750 });
    await page.goto(origin + "/forgot-password");
    const email = page.getByLabel("Email address");
    const submit = page.getByRole("button", { name: "Send reset code" });
    await email.fill("unknown@example.invalid");
    await submit.click();
    await expect(page).toHaveURL(origin + "/forgot-password?challenge=v2");
    await expect(page.locator("#captcha-widget")).toHaveAttribute(
      "data-size",
      "compact",
    );
    await email.fill("unknown@example.invalid");
    await submit.click();
    await expect(page.locator("#captcha-status")).toContainText(
      "Complete human verification",
    );
    await page.getByRole("checkbox").check();
    await submit.click();
    await expect(page).toHaveURL(origin + "/reset-password");
    expect(requests).toEqual(["forgot_password", "checked"]);
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
  }
});
