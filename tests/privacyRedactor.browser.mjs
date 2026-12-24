import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:4180";
const browser = await puppeteer.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  // Block outside traffic by failing every other host lookup. Request
  // interception is not safe here: Chrome sometimes cannot resume a paused
  // request made by the OCR worker, and the scan then waits forever.
  // A system proxy would do its own lookups, so it must be off.
  args: [
    "--no-proxy-server",
    `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${new URL(base).hostname}`,
  ],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1050 });
  const requests = [];
  const isExternal = url => !url.startsWith(base) && !/^(data|blob):/.test(url);
  page.on("request", request => {
    requests.push({
      url: request.url(),
      method: request.method(),
      data: request.postData(),
    });
  });
  const reached = [];
  page.on("response", response => {
    if (isExternal(response.url())) reached.push(response.url());
  });
  page.on("pageerror", e => console.error("PAGE ERROR", e.message));
  await page.goto(`${base}/screenshot-redactor`);
  const click = async text => {
    await page.evaluate(text => {
      const button = Array.from(document.querySelectorAll("button")).find(
        b => b.textContent.trim() === text
      );
      if (!button) throw new Error(`Missing ${text}`);
      button.click();
    }, text);
  };
  // The prerendered button is visible before the page script has attached its
  // handler, so wait for React to own it before clicking.
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll("button")).some(
      b =>
        b.textContent.trim() === "Try example" &&
        Object.keys(b).some(key => key.startsWith("__reactProps"))
    )
  );
  await click("Try example");
  await page.waitForSelector('[data-testid="redaction-surface"]');
  assert.equal(
    await page.$eval(
      "button",
      () =>
        Array.from(document.querySelectorAll("button")).find(b =>
          b.textContent.includes("Download redacted")
        ).disabled
    ),
    true
  );
  await click("Scan for private details");
  await page.waitForFunction(
    () =>
      /Found|No suggestions|Scan could not/.test(
        document.querySelector('[role="status"]').textContent
      ),
    { timeout: 120000 }
  );
  const status = await page.$eval('[role="status"]', e => e.textContent);
  const warnings = await page.$$eval('[role="alert"]', els =>
    els.map(e => e.textContent)
  );
  console.log({ status, warnings });
  assert.deepEqual(warnings, []);
  assert.ok((await page.$$('[data-region="Email"]')).length >= 1);
  assert.ok((await page.$$('[data-region="Phone"]')).length >= 1);
  await click("Add area");
  assert.equal((await page.$$('[data-region="Manual"]')).length, 1);
  // Export through the actual UI, capture the resulting Blob URL before the browser downloads.
  await page.evaluate(() => {
    window.savedExport = null;
    const native = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download.endsWith("-redacted.png"))
        window.savedExport = this.href;
      else native.call(this);
    };
    const label = Array.from(document.querySelectorAll("label")).find(e =>
      e.textContent.includes("I reviewed")
    );
    label.querySelector("input").click();
  });
  await click("Download redacted PNG");
  await page.waitForFunction(() => window.savedExport !== null);
  const pixels = await page.evaluate(async () => {
    const blob = await (await fetch(window.savedExport)).blob();
    const image = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const original = document.querySelector(
      'img[alt="Screenshot being redacted"]'
    );
    const bounds = original.getBoundingClientRect();
    const hidden = Array.from(document.querySelectorAll("[data-region]")).map(
      e => {
        const b = e.getBoundingClientRect();
        const x = Math.round(
          ((b.left + b.width / 2 - bounds.left) / bounds.width) * image.width
        );
        const y = Math.round(
          ((b.top + b.height / 2 - bounds.top) / bounds.height) * image.height
        );
        return Array.from(ctx.getImageData(x, y, 1, 1).data);
      }
    );
    return {
      width: image.width,
      height: image.height,
      hidden,
      type: blob.type,
    };
  });
  assert.equal(pixels.type, "image/png");
  assert.equal(pixels.width, 1100);
  assert.equal(pixels.height, 640);
  for (const pixel of pixels.hidden) assert.deepEqual(pixel, [0, 0, 0, 255]);
  assert.ok(
    !requests.some(
      r => r.method === "POST" && /alex@example|555-0123/.test(r.data || "")
    )
  );
  await mkdir("output/playwright", { recursive: true });
  await page.screenshot({
    path: "output/playwright/redactor-desktop.png",
    fullPage: true,
  });
  await page.setViewport({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth
    ),
    false
  );
  await page.screenshot({
    path: "output/playwright/redactor-mobile.png",
    fullPage: true,
  });
  await click("Clear image");
  assert.equal((await page.$$("[data-region]")).length, 0);
  if (process.env.FACE_FIXTURE) {
    await (
      await page.$('input[type="file"]')
    ).uploadFile(process.env.FACE_FIXTURE);
    await page.waitForSelector('[data-testid="redaction-surface"]');
    await page.evaluate(() => {
      const label = Array.from(document.querySelectorAll("label")).find(e =>
        e.textContent.includes("Include Simplified")
      );
      label.querySelector("input").click();
    });
    await click("Scan for private details");
    await page.waitForFunction(
      () =>
        /Found|No suggestions|Scan could not/.test(
          document.querySelector('[role="status"]').textContent
        ),
      { timeout: 120000 }
    );
    assert.ok(
      (await page.$$('[data-region="Face"]')).length >= 1,
      "real face must be detected"
    );
    assert.deepEqual(
      await page.$$eval('[role="alert"]', es => es.map(e => e.textContent)),
      []
    );
    console.log(
      "PASS: real portrait face detection with Chinese OCR resources"
    );
    await click("Scan for private details");
    await click("Cancel");
    await click("Clear image");
    await click("Try example");
    await page.waitForSelector('[data-testid="redaction-surface"]');
    assert.equal(
      (await page.$$("[data-region]")).length,
      0,
      "cancelled result must not affect next image"
    );
  }
  assert.deepEqual(reached, [], "outside hosts must stay blocked");
  assert.ok(
    requests.some(r => r.url.endsWith("/ocr/eng.traineddata.gz")),
    "requests made by the OCR worker must be recorded"
  );
  // MediaPipe reports usage to Google when a detector closes; the build removes that.
  assert.deepEqual(
    requests
      .filter(r => new URL(r.url).hostname.endsWith(".pa.googleapis.com"))
      .map(r => `${r.method} ${r.url}`),
    [],
    "scanning must not contact Google's logging host"
  );
  console.log(
    "PASS: real OCR + face model initialization, manual area, reviewed export, solid pixels, mobile width, clear state; external requests blocked."
  );
} finally {
  await browser.close();
}
