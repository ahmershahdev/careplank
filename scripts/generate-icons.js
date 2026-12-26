import { chromium } from "playwright";
import { readFileSync, existsSync } from "node:fs";

const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROME_PATH ??
    (existsSync(chrome) ? chrome : undefined),
});
try {
  const svg = readFileSync(
    new URL("../public/favicon.svg", import.meta.url),
    "utf8",
  ).replace("viewBox=", 'width="100%" height="100%" viewBox=');
  for (const size of process.argv.includes("--social-only") ? [] : [192, 512, 1024]) {
    const page = await browser.newPage({
      viewport: { width: size, height: size },
      deviceScaleFactor: 1,
    });
    await page.setContent(
      `<html><body style="margin:0;background:#102b4b;display:grid;place-items:center;height:100vh"><div style="width:80%;height:80%">${svg}</div></body></html>`,
    );
    await page.screenshot({
      path:
        size === 1024
          ? "ios/Careplank/Assets.xcassets/AppIcon.appiconset/AppIcon.png"
          : `public/icon-${size}.png`,
    });
    await page.close();
  }
  const social = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  const image = readFileSync(new URL("../public/images/hospital-small.webp", import.meta.url)).toString("base64");
  const displayFont = readFileSync(new URL("../public/fonts/instrument-serif-latin.woff2", import.meta.url)).toString("base64");
  const bodyFont = readFileSync(new URL("../public/fonts/manrope-latin.woff2", import.meta.url)).toString("base64");
  await social.setContent(`<!doctype html><html><head><style>
    @font-face{font-family:Instrument;src:url(data:font/woff2;base64,${displayFont}) format("woff2")}
    @font-face{font-family:Manrope;src:url(data:font/woff2;base64,${bodyFont}) format("woff2");font-weight:200 800}
    *{box-sizing:border-box}
    body{margin:0;background:#e8f2ff;color:#102853;font-family:Manrope,sans-serif;height:630px;display:grid;grid-template-columns:1fr 1.06fr;gap:38px;padding:45px}
    .copy{display:flex;flex-direction:column;justify-content:center}
    .brand{display:flex;align-items:center;gap:12px;font-weight:800;font-size:30px;letter-spacing:-1.5px}
    .brand-mark{width:46px;height:46px}
    h1{font:800 69px/1.06 Manrope,sans-serif;letter-spacing:-4px;margin:42px 0 23px}
    p{font-size:20px;line-height:1.55;color:#48657a;max-width:450px;margin:0}
    .photo{min-width:0}
    .photo img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 18px 17px #184d8d24);display:block}
  </style></head><body><div class="copy"><div class="brand"><div class="brand-mark">${svg}</div>careplank.</div><h1>Care that<br>comes together.</h1><p>Appointments, care plans and your care team in one place.</p></div><div class="photo"><img src="data:image/webp;base64,${image}" alt=""></div></body></html>`);
  await social.evaluate(() => document.fonts.ready);
  await social.screenshot({ path: "public/social-card.png" });
  await social.close();
} finally {
  await browser.close();
}
