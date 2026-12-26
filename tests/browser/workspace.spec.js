import { withWorkspace } from "./isolated-workspace.js";
import {
  test,
  expect,
  installCoverage,
  saveCoverage,
} from "./coverage-fixture.js";
import { readFileSync } from "node:fs";

async function signIn(page, name = "Patient Alex Morgan") {
  await page.goto("/demo");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page).toHaveURL("/app/overview");
}
test("glacier account login, password controls and email verification", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill("patient2@example.invalid");
  await page
    .locator("#account-password")
    .fill("browser-synthetic-password-2026");
  await expect(page.locator("#strength-label")).toHaveCount(0);
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.locator("#account-password")).toHaveAttribute(
    "type",
    "text",
  );
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(page.locator("#account-password")).toHaveAttribute(
    "type",
    "password",
  );
  await page.screenshot({
    path: "test-results/glacier-login.png",
    fullPage: true,
  });
  await page.getByRole("checkbox", { name: /human/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/verify-email");
  await expect(
    page.getByRole("heading", { name: "Check your email." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Resend code in/ }),
  ).toBeDisabled();
  await page.screenshot({
    path: "test-results/glacier-verification.png",
    fullPage: true,
  });
  const { code } = JSON.parse(
    readFileSync("test-results/email-fixture.json", "utf8"),
  );
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Hello, Jamie." }),
  ).toBeVisible();
});
test("desktop patient journey and accessible navigation", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Care that comes together." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "See how it works" }),
  ).toHaveCount(0);
  const footer = page.locator(".site-footer");
  await expect(
    footer.getByRole("link", { name: "support@ahmershah.dev" }),
  ).toHaveAttribute("href", "mailto:support@ahmershah.dev");
  await expect(
    footer.getByRole("link", { name: "ahmershah.dev", exact: true }),
  ).toHaveAttribute("href", "https://ahmershah.dev/");
  await page.screenshot({
    path: "test-results/landing-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("link", { name: "Explore the workspace" }).click();
  await page
    .getByRole("button", { name: "Patient Alex Morgan", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hello, Alex." }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/dashboard-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Book appointment", exact: true })
    .click();
  await page
    .getByPlaceholder("Search by name or specialty")
    .fill("Dermatology");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Dr. Nora Patel" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View availability" }).click();
  await page.getByLabel("Reason for visit").fill("Synthetic follow-up");
  await page.getByLabel("Visit type").click();
  await page.screenshot({
    path: "test-results/glacier-dropdown.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await page.getByLabel("Visit type").selectOption("Video");
  await page.getByRole("button", { name: "Confirm appointment" }).click();
  await expect(page.getByRole("status")).toContainText("Appointment booked.");
  await expect(page.getByText("Synthetic follow-up")).toBeVisible();
  await page.getByRole("link", { name: "Messages", exact: true }).click();
  await page.getByRole("link", { name: /Dr. Nora Patel/ }).click();
  await page.getByLabel("Your message").fill("Hello from the browser journey.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Hello from the browser journey.")).toBeVisible();
  await page.getByRole("link", { name: "Health records", exact: true }).click();
  await page.getByLabel("Document title").fill("Browser document");
  await page.getByLabel("Document text").fill("Synthetic content");
  await page.getByRole("button", { name: "Save record" }).click();
  await expect(page.getByText("Browser document")).toBeVisible();
  await page.getByRole("link", { name: "Care plan", exact: true }).click();
  await page.getByRole("button", { name: "Mark complete" }).first().click();
  await expect(page.getByText("Completed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Theme:/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: /Theme:/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});
test("mobile layout stays within viewport and navigation works", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.screenshot({
    path: "test-results/landing-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await signIn(page, "Caregiver Taylor Morgan");
  await page.screenshot({
    path: "test-results/dashboard-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("link", { name: "Care circle", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Care circle" }),
  ).toBeVisible();
  await expect(page.getByText("Alex Morgan", { exact: true })).toBeVisible();
});
test("clinician and administrator have scoped workspace tools", async ({
  page,
}) => {
  await signIn(page, "Clinician Dr. Maya Chen");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  const name = page.getByLabel("Professional name");
  const originalName = await name.inputValue();
  for (const next of ["Dr. Maya L. Chen", originalName]) {
    await name.fill(next);
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile saved.")).toBeVisible();
    await page.reload();
    await expect(name).toHaveValue(next);
  }
  await page.getByRole("link", { name: "Health records", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).count();
  await page.getByLabel("Document title").fill("Browser clinician note");
  await page.getByLabel("Document text").fill("Synthetic clinician note");
  await page.getByRole("button", { name: "Save record" }).click();
  await expect(page.getByText("Browser clinician note")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Open demo workspace" }).click();
  await page
    .getByRole("button", { name: "Administrator Casey Wilson", exact: true })
    .click();
  await page.getByRole("link", { name: "Audit history", exact: true }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Health records", exact: true }),
  ).toHaveCount(0);
});
test("two independent browser sessions negotiate a local video call", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const patientContext = await browser.newContext({
    baseURL,
    permissions: ["camera", "microphone"],
  });
  const clinicianContext = await browser.newContext({
    baseURL,
    permissions: ["camera", "microphone"],
  });
  await installCoverage(patientContext);
  await installCoverage(clinicianContext);
  const patient = await patientContext.newPage(),
    clinician = await clinicianContext.newPage();
  try {
    await signIn(patient);
    await signIn(clinician, "Clinician Dr. Maya Chen");
    await patient.goto("/app/consultation/visit-1");
    await clinician.goto("/app/consultation/visit-1");
    await patient.getByRole("button", { name: "Confirm readiness" }).click();
    await clinician.getByRole("button", { name: "Confirm readiness" }).click();
    await clinician.getByRole("button", { name: "Start call" }).click();
    await expect(clinician.locator("#media-status")).toContainText(
      "Call started.",
      { timeout: 30000 },
    );
    await patient
      .getByRole("button", { name: "Connect to call" })
      .click({ timeout: 30000 });
    await expect(clinician.locator("#remote-video")).toBeVisible({
      timeout: 15000,
    });
    await expect(patient.locator("#remote-video")).toBeVisible({
      timeout: 15000,
    });
    await clinician.getByRole("button", { name: "End consultation" }).click();
    await expect(patient.locator("#media-status")).toContainText(
      "This consultation has ended.",
      { timeout: 10000 },
    );
  } finally {
    await saveCoverage(patientContext, testInfo, "patient.coverage.json");
    await saveCoverage(clinicianContext, testInfo, "clinician.coverage.json");
    await patientContext.close();
    await clinicianContext.close();
  }
});
test("offline navigation displays a safe fallback without private data", async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(
    page.getByRole("heading", { name: "Hello, Alex." }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.goto("/app/records");
  await expect(
    page.getByRole("heading", { name: "You're offline." }),
  ).toBeVisible();
  await expect(page.getByText("Annual wellness visit")).toHaveCount(0);
  await context.setOffline(false);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(
    page.getByRole("heading", { name: "Hello, Alex." }),
  ).toBeVisible();
});

test("care guides, pull switch and missing pages work with keyboard and pointer", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const toggle = page.locator("#theme-toggle");
  const box = await toggle.boundingBox();
  await page.mouse.move(box.x + box.width - 15, box.y + box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 15, box.y + box.height + 44, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(toggle).toHaveAttribute("data-dark", "true");
  await page.reload();
  await expect(toggle).toHaveAttribute("data-dark", "true");
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("data-dark", "false");
  for (const [id, role] of [
    ["calendar", "Receptionist"],
    ["messages", "Medical assistant"],
    ["records", "Records clerk"],
    ["heart", "Pharmacist"],
  ]) {
    const panel = page.locator("#guide-" + id);
    if (!(await panel.evaluate((el) => el.open)))
      await panel.locator("summary").press("Enter");
    await expect(panel.locator("strong")).toHaveText(role);
    await expect(panel.locator("p")).toBeVisible();
    await expect(page.locator(".guide-stage .present")).toHaveAttribute(
      "data-staff",
      id,
    );
  }
  await page.locator("#guide-heart summary").click();
  await expect(page.locator("#guide-heart p")).toBeHidden();
  for (const path of ["/missing-route", "/app/missing-route"]) {
    const response = await page.goto(path);
    expect(response.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: /Page not found/ }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Back to home" }).click();
    await expect(page).toHaveURL("/");
  }
});

test("administrators filter clinic accounts by role and specialty", async ({
  page,
}) => {
  await signIn(page, "Administrator Casey Wilson");
  await page.getByRole("link", { name: "People", exact: true }).click();
  await page.getByRole("button", { name: "Doctors", exact: true }).click();
  await page.getByLabel("Find a person").fill("Cardiology");
  await expect(page.locator("[data-role]:visible")).toHaveCount(1);
  await expect(page.locator("[data-role]:visible")).toContainText(
    "Dr. Elias Brooks",
  );
  await page.getByLabel("Find a person").clear();
  await page.getByRole("button", { name: "Patients", exact: true }).click();
  await expect(page.locator('[data-role="clinician"]:visible')).toHaveCount(0);
  await expect(
    page.locator('[data-role="patient"]:visible').first(),
  ).toBeVisible();
});

test("invited patient signs up, resets their password and verifies a new login", async ({
  page,
}) => {
  test.setTimeout(90000);
  const email = "invited-browser@example.invalid";
  const code = () =>
    JSON.parse(readFileSync("test-results/email-fixture.json", "utf8")).code;
  await signIn(page, "Administrator Casey Wilson");
  await page.goto("/app/operations");
  await page.getByLabel("Full name").fill("Synthetic Patient");
  await page.getByLabel("Invited email address").fill(email);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText("Invitation code sent.")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Sign up", exact: true }).click();
  await expect(page).toHaveURL("/signup");
  await page.getByLabel("Invited email address").fill(email);
  await page.getByLabel("Invitation code").fill(code());
  await page
    .locator("#account-password")
    .fill("first synthetic browser password!");
  await page.getByRole("checkbox", { name: /human/ }).check();
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL("/app/overview");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("checkbox", { name: /human/ }).check();
  await page.getByRole("button", { name: "Send reset code" }).click();
  await expect(page).toHaveURL("/reset-password");
  await expect(page.locator(".password-strength")).toHaveCount(0);
  await page.getByLabel("Reset code").fill(code());
  const password = "replacement synthetic browser password!";
  await page.locator("#account-password").fill(password);
  await page.getByRole("checkbox", { name: /human/ }).check();
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText(/Password updated/)).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.locator("#account-password").fill(password);
  await page.getByRole("checkbox", { name: /human/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/verify-email");
  await page.getByLabel("Verification code").fill(code());
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL("/app/overview");
});

test("revoking caregiver access while offline prevents access after reconnect", async ({ browser }) => {
  await withWorkspace(4384, async (baseURL) => {
    const patient = await browser.newContext({ baseURL });
    const caregiver = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    try {
      const owner = await patient.newPage();
      const reader = await caregiver.newPage();
      await signIn(owner);
      await reader.goto("/demo");
      await reader.getByRole("button", { name: /Caregiver/ }).click();
      await expect(reader).toHaveURL("/app/overview");
      await reader.goto("/app/records");
      await reader.evaluate(async () => navigator.serviceWorker.ready.then(() => true));
      await reader.reload();
      await reader.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      const title = "Annual wellness visit";
      await expect(reader.getByText(title).first()).toBeVisible();
      await caregiver.setOffline(true);
      await reader.reload();
      await expect(reader.getByRole("heading", { name: "You're offline." })).toBeVisible();
      await expect(reader.getByText(title)).toHaveCount(0);

      await owner.goto("/app/sharing");
      owner.once("dialog", (dialog) => dialog.accept());
      await owner.getByRole("button", { name: "Revoke access" }).first().click();
      await expect(owner.getByText("Access revoked", { exact: true }).first()).toBeVisible();
      await caregiver.setOffline(false);
      await reader.getByRole("link", { name: "Try again" }).click();
      await expect(reader).toHaveURL("/app/overview");
      await reader.goto("/app/records");
      await expect(reader.getByText(title)).toHaveCount(0);
      const result = await caregiver.request.get("/app/export/record-1");
      expect(result.status()).toBe(403);
    } finally {
      await caregiver.close();
      await patient.close();
    }
  });
});
