// Run after pnpm build: node tests/seo.browser.mjs
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import puppeteer from 'puppeteer-core';

const root = path.resolve('dist/public');
const app = express();
// Cloudflare Pages resolves /blog.html before the /blog/ article directory.
app.use(async (req, res, next) => {
  if (req.path === '/' || path.extname(req.path)) return next();
  const html = path.join(root, `${req.path}.html`);
  try { await access(html); } catch { return next(); }
  res.sendFile(html);
});
app.use(express.static(root, { extensions: ['html'] }));
app.use((_req, res) => res.status(404).sendFile(path.join(root, '404.html')));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.on('listening', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const downloads = await mkdtemp(path.join(tmpdir(), 'blankai-seo-test-'));
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', request => {
    requests.push(request.url());
    if (/^https?:/.test(request.url()) && !request.url().startsWith(origin)) void request.abort();
    else void request.continue();
  });

  // Check the HTML a crawler receives, before JavaScript runs.
  const sitemap = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  const titles = new Set();
  for (const url of urls) {
    const response = await fetch(origin + new URL(url).pathname);
    assert.equal(response.status, 200, url);
    const html = await response.text();
    const seo = await page.evaluate(source => {
      const doc = new DOMParser().parseFromString(source, 'text/html');
      return {
        title: doc.title,
        h1: doc.querySelectorAll('h1').length,
        description: doc.querySelector('meta[name="description"]')?.content,
        canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
        noindex: doc.querySelector('meta[name="robots"]')?.content.includes('noindex'),
        schemas: [...doc.querySelectorAll('script[type="application/ld+json"]')].map(node => JSON.parse(node.textContent)),
      };
    }, html);
    assert.equal(seo.h1, 1, url);
    assert.equal(seo.canonical, url, url);
    assert.ok(seo.title && seo.description && !seo.noindex, url);
    assert.ok(!titles.has(seo.title), `duplicate title: ${url}`);
    titles.add(seo.title);
    assert.ok(seo.schemas.length, `missing schema: ${url}`);
    assert.ok(!html.includes('Loading page…'), `unfinished prerender: ${url}`);
  }
  assert.equal((await fetch(`${origin}/missing-seo-test-page`)).status, 404);
  console.log(`PASS: ${urls.length} prerendered pages, metadata, unique titles, JSON-LD and real 404`);

  await page.setViewport({ width: 390, height: 667, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => {
    window.__seoRouteFallbackSeen = false;
    new MutationObserver(() => {
      if (document.getElementById('root')?.textContent.trim() === 'Loading page…') window.__seoRouteFallbackSeen = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(origin, { waitUntil: 'networkidle0' });
  assert.equal(await page.evaluate(() => window.__seoRouteFallbackSeen), false, 'homepage must not blank the prerendered hero for a route fallback');
  assert.ok(!requests.some(url => /\/(ExifViewer|ImageDiff|ScreenshotRedactor|ProcessingResults|MetadataViewerPanel|full\.esm)-/.test(url)), 'unrelated tools loaded on homepage');
  assert.ok(!requests.some(url => /fonts\.googleapis|fonts\.gstatic|\/sample\.jpg$/.test(url)), 'legacy initial resources loaded');
  await page.click('button[aria-label="Open menu"]');
  const drawerSelector = 'div[aria-hidden].overflow-y-auto';
  const drawer = await page.$(drawerSelector);
  const menu = await drawer.evaluate(node => {
    node.scrollTop = node.scrollHeight;
    const box = node.getBoundingClientRect();
    const last = node.querySelector('a:last-of-type');
    return { height: node.clientHeight, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop, bottom: box.bottom, inert: node.inert, hasLink: !!last };
  });
  assert.ok(menu.height <= 603 && menu.scrollHeight > menu.height && menu.scrollTop > 0 && !menu.inert && menu.hasLink, JSON.stringify(menu));
  await page.click('button[aria-label="Close menu"]');
  assert.ok(await drawer.evaluate(node => node.inert));
  console.log('PASS: short mobile menu scrolls and closed drawer is inert');

  // Exercise both deferred tool chunks through the real upload/clean/download flow.
  const client = await page.createCDPSession();
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await (await page.$('input[type="file"]')).uploadFile(path.resolve('client/public/sample.jpg'));
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => /Remove Metadata\s*\(1\)/.test(button.textContent)));
  await page.waitForSelector('#home-metadata-group-file');
  assert.ok(requests.some(url => /\/MetadataViewerPanel-/.test(url)), 'metadata panel loaded on demand');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(button => /Remove Metadata\s*\(1\)/.test(button.textContent)).click());
  await page.waitForFunction(() => document.body.innerText.includes('Output re-scan: no personal, AI or provenance metadata in the new file.'));
  await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Download').click());
  let files = [];
  for (let attempt = 0; attempt < 50; attempt++) {
    files = (await readdir(downloads)).filter(name => !name.endsWith('.crdownload'));
    if (files.length) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(files.length, 1, 'download completed');
  const image = await readFile(path.join(downloads, files[0]));
  assert.equal(image.subarray(0, 3).toString('hex'), 'ffd8ff');
  assert.ok(requests.some(url => /\/ProcessingResults-/.test(url)), 'results loaded on demand');
  console.log('PASS: upload, lazy metadata/results, clean output re-scan and JPEG download');

  // Compare a real marked PNG with its downloaded copy through the label tool.
  const labelToolUrl = origin + '/ai-info-remover';
  assert.ok(urls.some(url => new URL(url).pathname === '/ai-info-remover'), 'label tool in sitemap');
  await page.goto(labelToolUrl, { waitUntil: 'networkidle0' });
  const signalTable = 'table[aria-label="Embedded label signals"]';
  await page.click('::-p-text(Try sample photo)');
  await page.waitForFunction(selector =>
    document.querySelector(selector)?.textContent.includes('trainedAlgorithmicMedia'), {}, signalTable);
  assert.ok(await page.$eval(signalTable, table => table.textContent.includes('Manifest present · mentions OpenAI')));
  await page.click('::-p-aria(Create clean copy[role="button"])');
  await page.waitForSelector('a[download]');
  const sampleSignals = await page.$eval(signalTable, table =>
    [...table.tBodies[0].rows].slice(0, 2).map(row => row.cells[2].textContent.trim()));
  assert.deepEqual(sampleSignals, ['Not found', 'Not found']);
  const labelInput = await page.waitForSelector('#label-photo');
  await labelInput.uploadFile(path.resolve('client/public/examples/png-metadata-demo.png'));
  const workflowRow = () => page.$eval(signalTable, table => {
    const row = [...table.rows].find(row => row.cells[0].textContent.includes('AI tool or workflow'));
    return [...row.cells].map(cell => cell.textContent.trim());
  });
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent.includes('ComfyUI'), {}, signalTable);
  assert.match((await workflowRow())[1], /ComfyUI/i);
  await page.select('select', 'linkedin');
  await page.waitForFunction(() => [...document.querySelectorAll('h3')].some(h => h.textContent.includes('LinkedIn')));
  assert.match((await workflowRow())[1], /ComfyUI/i, 'changing platform preserves the original scan');
  await page.click('::-p-aria(Create clean copy[role="button"])');
  const download = await page.waitForSelector('a[download]');
  const result = await workflowRow();
  assert.match(result[1], /ComfyUI/i);
  assert.equal(result[2], 'Not found', 'cleaned workflow field');
  const cleanedPath = path.join(downloads, await download.evaluate(link => link.download));
  await download.click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'clean comparison fits a narrow viewport');
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await access(cleanedPath).then(() => true, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal((await readFile(cleanedPath)).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

  const [chooser] = await Promise.all([
    page.waitForFileChooser(),
    page.click('::-p-aria(Choose another photo[role="button"])'),
  ]);
  await chooser.accept([cleanedPath]);
  await page.waitForFunction(selector => {
    const row = document.querySelector(selector)?.querySelector('tbody tr');
    return row?.cells.length === 2 && row.cells[1].textContent.trim() === 'Not found';
  }, {}, signalTable);
  assert.deepEqual(await workflowRow(), ['AI tool or workflow', 'Not found'], 'fresh scan of downloaded PNG');
  console.log('PASS: mobile label tool, platform switch, marked PNG, comparison and downloaded clean copy');

  await page.setViewport({ width: 1440, height: 1000 });
  await page.goto(`${origin}/exif-viewer`, { waitUntil: 'networkidle0' });
  assert.equal(await page.$$eval('#exif-viewer-sd', nodes => nodes.length), 1);
  await page.click('nav a[href="/image-diff"]');
  await page.waitForFunction(() => location.pathname === '/image-diff' && document.querySelector('link[rel="canonical"]')?.href.endsWith('/image-diff'));
  assert.equal(await page.$$eval('#exif-viewer-sd', nodes => nodes.length), 0);
  await page.click('nav a[href="/exif-viewer"]');
  await page.waitForSelector('#exif-viewer-sd');
  assert.equal(await page.$$eval('#exif-viewer-sd', nodes => nodes.length), 1);
  console.log('PASS: EXIF schema stays unique across cold load and SPA navigation');

  requests.length = 0;
  await page.goto(`${origin}/blog`, { waitUntil: 'networkidle0' });
  assert.ok(!requests.some(url => /\/(MetadataRemoverTool|ScreenshotRedactor|ExifViewer|ImageDiff)-/.test(url)), 'blog loaded tool chunks');
  assert.deepEqual(errors, []);
  console.log('PASS: blog excludes tool chunks; no uncaught browser errors');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await rm(downloads, { recursive: true, force: true });
}
