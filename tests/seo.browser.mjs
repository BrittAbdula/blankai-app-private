// Run after pnpm build: node tests/seo.browser.mjs
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import JSZip from 'jszip';
import puppeteer from 'puppeteer-core';

const root = path.resolve('dist/public');
const app = express();
const verificationUploads = [];
let holdUploads;
let inflight = 0;
let peak = 0;
app.post('/api/openai-image-check', express.raw({ type: 'image/*', limit: '10mb' }), async (req, res) => {
  verificationUploads.push(req.body);
  const number = verificationUploads.length;
  if (number === 1) return res.set('Retry-After', '1').sendStatus(429);
  peak = Math.max(peak, ++inflight);
  await holdUploads;
  inflight--;
  if (number === 5) return res.sendStatus(502);
  res.json({
    c2pa: { type: 'c2pa', outcome: 'not_detected', validation_state: 'invalid', issuer: 'Unverified issuer' },
    synthid: { type: 'synthid', outcome: number === 2 ? 'detected' : 'not_detected',
      model: 'gpt-image', generated_at: '2026-07-27T18:34:12Z' },
  });
});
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
  let blockReports = false;
  page.on('request', request => {
    if (blockReports && /\/(ProcessingResults|MetadataViewerPanel)-/.test(request.url())) return void request.abort();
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
    const route = new URL(url).pathname;
    if (route === '/' || route === '/tiktok-ai-generated-label') {
      assert.ok(html.split('<footer')[0].includes('href="/video-metadata-remover"'), route);
    }
    if (['/instagram-ai-info-label', '/tiktok-ai-generated-label', '/remove-ai-content-credentials',
        '/remove-metadata-from-chatgpt-images', '/remove-metadata-from-apple-image-playground-images'].includes(route)) {
      assert.match(html, /href="\/ai-info-remover(?:#tiktok)?"/, route);
    }
    if (['/', '/ai-info-remover', '/ai-generator-metadata', '/remove-ai-content-credentials', '/remove-metadata-from-chatgpt-images',
        '/blog/does-removing-metadata-remove-synthid', '/blog/c2pa-vs-synthid-vs-iptc-ai-image-labels'].includes(route)) {
      assert.ok(html.split('<footer')[0].includes('href="/openai-image-checker"'), route);
    }
    if (route === '/openai-image-checker') {
      assert.match(html, /href="\/blog\/does-removing-metadata-remove-synthid"/);
      assert.match(html, /OpenAI Content Provenance API/);
    }
    if (route === '/ai-info-remover') {
      assert.match(html, /trainedAlgorithmicMedia/);
      assert.match(html, /Already labeled/);
    }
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

  const summary = '[aria-label="AI label summary"]';
  const marked = path.resolve('client/public/examples/ai-label-crane.png');
  const jpeg = path.resolve('client/public/sample.jpg');
  const mockEvents = () => page.evaluate(() => {
    window.events = [];
    window.gtag = (_, name, params) => window.events.push({ name, params });
  });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.goto(origin, { waitUntil: 'networkidle0' });
  await mockEvents();
  assert.ok(await page.$eval('a[href="/ai-info-remover"]', el => el.getBoundingClientRect().top < innerHeight));
  await (await page.$('input[type=file]')).uploadFile(marked);
  await page.waitForSelector(summary);
  assert.match(await page.$eval(summary, el => el.textContent), /Created with generative AI.*signature unverified/);
  await page.waitForSelector('#home-metadata-group-file');
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  await new Promise(resolve => setTimeout(resolve, 550));
  const position = await page.evaluate(selector => {
    const button = [...document.querySelectorAll('button')].find(b => /Remove Metadata\s*\(1\)/.test(b.textContent));
    return [document.querySelector(selector).getBoundingClientRect().top, button.getBoundingClientRect().bottom];
  }, summary);
  assert.ok(position[0] > 64 && position[1] <= 844, 'summary and clean action visible after EXIF viewer mounts ' + position);
  await page.click('::-p-text(Why might this be labeled AI?)');
  await page.click('::-p-text(Already labeled)');
  await page.waitForFunction(() => document.body.innerText.includes('Account Status'));
  await page.click('::-p-text(Why might this be labeled AI?)');
  await page.evaluate(() => {
    const start = [...document.querySelectorAll('button')].find(b => /Remove Metadata\s*\(1\)/.test(b.textContent));
    start.scrollIntoView({ block: 'center', behavior: 'instant' });
    window.framesSeen = [];
    const measure = () => {
      const stage = document.querySelector('[data-stage]')?.dataset.stage;
      window.framesSeen.push([stage, document.querySelector('#features').getBoundingClientRect().top]);
      if ([...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Download')) {
        window.downloadReady = true;
      } else requestAnimationFrame(measure);
    };
    start.click();
    requestAnimationFrame(measure);
  });
  await page.waitForFunction(() => window.downloadReady);
  const layout = await page.evaluate(() => {
    const download = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Download');
    const rect = download.getBoundingClientRect();
    return { frames: window.framesSeen.length, minTop: Math.min(...window.framesSeen.map(frame => frame[1])),
      download: [rect.top, rect.bottom], events: window.events };
  });
  assert.ok(layout.frames > 1 && layout.minTop >= 844, JSON.stringify(layout));
  assert.ok(layout.download[0] > 60 && layout.download[1] < 844, JSON.stringify(layout));
  for (const name of ['ai_label_entry_viewed', 'ai_label_explanation_opened', 'ai_label_review_opened']) {
    assert.ok(layout.events.some(e => e.name === name && e.params.input_source === 'user'), name);
  }
  console.log('PASS: mobile label guidance, stable processing area and visible download', layout.minTop, layout.download);

  await page.goto(origin + '/tiktok-ai-generated-label', { waitUntil: 'networkidle0' });
  await mockEvents();
  const selectMixed = async good => page.evaluate(async good => {
    const dt = new DataTransfer();
    const image = await (await fetch('/sample.jpg')).blob();
    dt.items.add(new File([image.slice(0, 40)], 'PRIVATE-corrupt.jpg', { type: 'image/jpeg' }));
    if (good) dt.items.add(new File([image], 'PRIVATE-ok.jpg', { type: 'image/jpeg' }));
    const input = document.querySelector('input[type=file]');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, good);
  await selectMixed(true);
  await page.waitForSelector(summary + ' li button');
  await page.click(summary + ' li button');
  assert.equal(await page.$eval('section select', select => select.value), 'tiktok');
  const startBatch = () => page.evaluate(() => [...document.querySelectorAll('button')].find(b => /Remove Metadata\s*\(\d+\)/.test(b.textContent)).click());
  await startBatch();
  await page.waitForSelector('[data-stage=done] button');
  await page.click('::-p-text(New batch)');
  await selectMixed(false);
  await page.waitForSelector(summary);
  await startBatch();
  await page.waitForSelector('[data-stage=error]');
  const events = await page.evaluate(() => window.events);
  const failures = events.filter(e => e.name === 'remover_file_failed' && e.params.failure_stage === 'decode');
  assert.deepEqual(failures.map(f => f.params.outcome), ['partial', 'failed']);
  assert.equal(failures[0].params.batch_size, '2-5');
  assert.equal(failures[0].params.input_format, 'jpeg');
  assert.ok(events.some(e => e.name === 'remover_processing_completed' && e.params.failed_count === 1));
  assert.equal(events.filter(e => e.name === 'remover_processing_failed').length, 1);
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE|\.jpg|GPS|damaged|ChatGPT|trainedAlgorithmicMedia/);
  console.log('PASS: TikTok default, partial and total failure analytics without private file details');

  await page.goto(origin, { waitUntil: 'networkidle0' });
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    const b = await (await fetch('/examples/ai-label-crane-preview.webp')).blob();
    for (let i = 0; i < 21; i++) dt.items.add(new File([b], 'pic-' + i + '.webp', { type: b.type }));
    const input = document.querySelector('[data-hero-picker]');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(selector => document.querySelectorAll(selector + ' li').length === 20, {}, summary);
  assert.match(await page.$eval('[role=alert]', el => el.textContent), /pic-20/);
  await startBatch();
  await page.waitForSelector('::-p-text(Download ZIP)');
  await page.click('::-p-text(Download ZIP)');
  const zipPath = path.join(downloads, 'blankai-cleaned-20-images.zip');
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await access(zipPath).then(() => true, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const zip = await JSZip.loadAsync(await readFile(zipPath));
  assert.equal(Object.values(zip.files).filter(file => !file.dir).length, 20);
  console.log('PASS: homepage 20-photo limit, ZIP saved and 20 files verified');

  // Compare a real marked PNG with its downloaded copy through the label tool.
  const labelToolUrl = origin + '/ai-info-remover';
  assert.ok(urls.some(url => new URL(url).pathname === '/ai-info-remover'), 'label tool in sitemap');
  await page.goto(labelToolUrl, { waitUntil: 'networkidle0' });
  await mockEvents();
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

  assert.deepEqual(await page.evaluate(() => window.events.filter(e => e.name === 'ai_label_scan_completed').map(e => e.params.input_source)), ['sample', 'user', 'user']);
  await labelInput.uploadFile(jpeg, marked);
  await page.waitForSelector(summary + ' li:nth-child(2) button');
  await page.click(summary + ' li:nth-child(2) button');
  assert.match(await page.$eval(signalTable, t => t.textContent), /trainedAlgorithmicMedia/);
  await page.click('::-p-aria(Create clean copy[role="button"])');
  await page.waitForSelector('a[download]');
  await page.click(summary + ' li:first-child button');
  assert.equal(await page.$('a[download]'), null, 'no stale download after switching photos');
  assert.doesNotMatch(await page.$eval(signalTable, t => t.textContent), /trainedAlgorithmicMedia/);
  await page.evaluate(async () => {
    const input = document.querySelector('#label-photo');
    const dt = new DataTransfer();
    dt.items.add(new File(['bad'], 'bad.txt'));
    const b = await (await fetch('/examples/ai-label-crane-preview.webp')).blob();
    for (let i = 0; i < 21; i++) dt.items.add(new File([b], i + '-long-name.webp'));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(selector => document.querySelectorAll(selector + ' li').length === 20, {}, summary);
  assert.match(await page.$eval('[role=alert]', el => el.textContent), /bad.txt.*20-long-name/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log('PASS: batch file switching, stale copy protection, sample attribution and 20-photo limit');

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

  // An open tab may lose deferred assets when a new build replaces them.
  await page.setViewport({ width: 320, height: 667, isMobile: true, hasTouch: true });
  await page.setCacheEnabled(false);
  blockReports = true;
  await page.goto(origin, { waitUntil: 'networkidle0' });
  await mockEvents();
  await (await page.$('[data-hero-picker]')).uploadFile(marked);
  await page.waitForSelector(summary);
  await page.waitForFunction(() => document.body.innerText.includes('The detailed viewer could not load'));
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= document.documentElement.clientWidth), 'no narrow screen overflow');
  await startBatch();
  const fallback = await page.waitForSelector('[data-stage=done] a[download]');
  assert.equal(await fallback.evaluate(link => link.download), 'ai-label-crane-clean.png');
  await fallback.click();
  const fallbackFile = path.join(downloads, 'ai-label-crane-clean.png');
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await access(fallbackFile).then(() => true, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const fallbackBytes = await readFile(fallbackFile);
  assert.equal(fallbackBytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(!fallbackBytes.includes(Buffer.from('caBX')));
  assert.ok(await page.evaluate(() => window.events.some(e => e.name === 'remover_report_failed')));
  blockReports = false;
  console.log('PASS: 320px viewport, missing viewer and report scripts, clean PNG still downloadable');

  assert.ok(urls.includes('https://blankai.app/video-metadata-remover'));
  await page.goto(origin + '/video-metadata-remover', { waitUntil: 'networkidle0' });
  assert.match(await page.$eval('main input[type=file]', node => node.accept), /\.mp4,\.mov/);
  assert.ok(!requests.some(url => /\/(videoCredentials-|c2pa_bg-)/.test(url)), 'credential SDK must be lazy');
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= document.documentElement.clientWidth));
  await mockEvents();
  const video = path.join(downloads, 'PRIVATE.mp4');
  await writeFile(video, 'bad file');
  await (await page.$('#video input[type=file]')).uploadFile(video);
  await page.waitForSelector('#video [role=alert]');
  assert.deepEqual(await page.evaluate(() => window.events), []);

  // An MP4 container with GPS and encoder tags. The scan doesn't need decodable frames.
  const box = (type, ...parts) => {
    const data = Buffer.concat([Buffer.alloc(4), Buffer.from(type, 'latin1'), ...parts]);
    data.writeUInt32BE(data.length);
    return data;
  };
  const track = box('trak', box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from('vide'), Buffer.alloc(12))));
  const tags = box('udta', box('©xyz', Buffer.from('+12.3456+023.4567/')), box('©too', Buffer.from('Private editor')));
  await writeFile(video, Buffer.concat([box('ftyp', Buffer.from('isom'), Buffer.alloc(4)), box('moov', track, tags), box('mdat', Buffer.from('media'))]));
  await (await page.$('#video input[type=file]')).uploadFile(video);
  await page.waitForSelector('#video summary');
  assert.deepEqual(await page.evaluate(() => window.events), [{ name: 'video_ai_check_completed', params: {} }]);
  await page.click('#video summary');
  await page.waitForFunction(() => window.events.length === 2);
  await page.click('#video summary');
  await page.click('#video summary');
  for (const scope of ['gps_metadata', 'gps', 'metadata']) {
    if (scope !== 'gps_metadata') {
      await page.click('#video button::-p-text(Change selection)');
      await page.click('#video input[aria-label="Software & encoder tags"]');
      if (scope === 'metadata') await page.click('#video input[aria-label="GPS & location"]');
    }
    await page.click('#video button::-p-text(Remove selected metadata)');
    await page.waitForSelector('#video button::-p-text(Download clean copy)');
    await page.click('#video button::-p-text(Download clean copy)');
  }
  assert.deepEqual(await page.evaluate(() => window.events), [
    { name: 'video_ai_check_completed', params: {} },
    { name: 'video_ai_details_open', params: {} },
    ...['gps_metadata', 'gps', 'metadata'].flatMap(scope => {
      const params = { video_cleanup_scope: scope, video_selection: scope === 'gps_metadata' ? 'default' : 'custom' };
      return [{ name: `video_${scope}_removed`, params }, { name: 'video_download_click', params }];
    }),
  ]);
  console.log('PASS: video check, explanation, three cleanup scopes and downloads with action-only analytics');

  assert.ok(urls.includes('https://blankai.app/openai-image-checker'));
  await page.goto(origin + '/openai-image-checker', { waitUntil: 'networkidle0' });
  await (await page.$('main input[type=file]')).uploadFile(marked);
  const verify = 'button[aria-describedby=upload-notice]';
  await page.waitForSelector(verify);
  assert.match(await page.$eval('main', node => node.innerText), /C2PA manifest found/);
  assert.equal(verificationUploads.length, 0, 'selecting a photo must not upload it');
  await page.click(verify);
  await page.waitForSelector('main [role=alert]');
  assert.match(await page.$eval('main [role=alert]', node => node.innerText), /Too many checks/);
  assert.deepEqual(verificationUploads[0], await readFile(marked));
  await page.waitForFunction(() => document.body.innerText.includes('OpenAI signal detected'));
  assert.equal(verificationUploads.length, 2, 'a single automatic retry after a rate limit');
  const report = await page.$eval('main [role=status]', node => node.innerText);
  assert.match(report, /Invalid credentials/);
  assert.match(report, /gpt-image/);
  assert.match(report, /27 Jul 2026/);
  assert.doesNotMatch(report, /Unverified issuer/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => [...document.querySelectorAll('main button')].find(b => b.innerText.includes('Choose another')).click());
  await page.waitForSelector('main input[type=file]');
  await (await page.$('main input[type=file]')).uploadFile(path.resolve('client/public/examples/png-metadata-demo.png'));
  await page.waitForSelector(verify);
  assert.equal(verificationUploads.length, 2);
  await page.click(verify);
  await page.waitForFunction(() => document.body.innerText.includes('No OpenAI signals detected'));
  assert.doesNotMatch(await page.$eval('main [role=status]', node => node.innerText), /gpt-image/);
  assert.equal(verificationUploads.length, 3);
  console.log('PASS: local preview, explicit uploads, rate limit, independent results and reset');

  await page.setViewport({ width: 1280, height: 900 });
  await page.reload({ waitUntil: 'networkidle0' });
  await mockEvents();
  let release;
  holdUploads = new Promise(resolve => { release = resolve; });
  const images = await page.$('main input[type=file]');
  const demo = path.resolve('client/public/examples/png-metadata-demo.png');
  await images.uploadFile(jpeg, demo, marked);
  await page.waitForSelector(verify);
  assert.equal(verificationUploads.length, 3, 'multi-select is local');
  await page.click(verify);
  await page.waitForFunction(() => document.body.innerText.includes('2 checking'));
  await page.click('::-p-text(Pause queue)');
  const archive = new JSZip();
  const webp = await readFile('client/public/examples/ai-label-crane-preview.webp');
  archive.file('folder/PRIVATE.webp', webp);
  archive.file('duplicate.png', await readFile(demo));
  archive.file('note.txt', 'skipped');
  const inputZip = path.join(downloads, 'PRIVATE.zip');
  await writeFile(inputZip, await archive.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  await images.uploadFile(inputZip);
  await page.waitForFunction(() => document.body.innerText.includes('Duplicate image'));
  assert.equal(peak, 2);
  assert.equal(verificationUploads.length, 5);
  release();
  await page.waitForFunction(() => document.body.innerText.includes('1 failed'));
  assert.equal(verificationUploads.length, 5, 'paused queue stays paused');
  await page.click('::-p-text(Resume)');
  await page.waitForFunction(() => document.body.innerText.includes('2 of 4 verified'));
  assert.equal(verificationUploads.length, 6, 'new ZIP rows still await consent');
  await page.click('::-p-text(Retry failed)');
  await page.waitForFunction(() => document.body.innerText.includes('3 of 4 verified'));
  assert.equal(verificationUploads.length, 7);
  await page.click(verify);
  await page.waitForFunction(() => document.body.innerText.includes('4 of 4 verified'));
  assert.equal(verificationUploads.length, 8);
  assert.deepEqual(verificationUploads[7], webp);
  assert.equal(peak, 2);
  await page.select('select[aria-label="Filter results"]', 'Detected');
  await page.waitForFunction(() => document.body.innerText.includes('No images match'));
  await page.click('::-p-text(Export CSV)');
  const csvPath = path.join(downloads, 'blankai-image-report.csv');
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await access(csvPath).then(() => true, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const csv = await readFile(csvPath, 'utf8');
  assert.equal(csv.trim().split('\r\n').length, 5);
  assert.doesNotMatch(csv, /PRIVATE|gpt-image|Unverified issuer|Filename/);
  const batchEvents = await page.evaluate(() => window.events);
  for (const name of ['selected', 'preflight', 'zip_selected', 'batch_ready', 'appended', 'started',
    'batch_started', 'failed', 'retry', 'finished', 'batch_completed', 'export', 'batch_export']) {
    assert.ok(batchEvents.some(event => event.name === 'image_check_' + name), name);
  }
  assert.doesNotMatch(JSON.stringify(batchEvents), /PRIVATE|gpt-image|Unverified issuer|sample\.jpg|not_detected|png-metadata/);
  await page.setViewport({ width: 320, height: 700 });
  await page.select('select[aria-label="Filter results"]', 'All');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('::-p-text(Clear all)');
  await images.uploadFile(demo);
  await page.waitForSelector(verify);
  await page.click(verify);
  await page.waitForFunction(() => document.body.innerText.includes('Five checks per minute'));
  await page.click('::-p-text(Cancel pending)');
  await page.waitForSelector(verify);
  assert.equal(verificationUploads.length, 8, 'clear cannot reset pacing or send cancelled rows');
  console.log('PASS: concurrent checks, pause, ZIP append, deduplication, retry, CSV, analytics and pacing');

  // Exercise all four pacing windows against the mock server, with only the page's clock advanced.
  await page.reload({ waitUntil: 'networkidle0' });
  peak = 0;
  await page.evaluate(async () => {
    const bytes = await (await fetch('/examples/png-metadata-demo.png')).blob();
    const files = new DataTransfer();
    for (let n = 0; n < 20; n++) files.items.add(new File([bytes, String(n)], n + '.png'));
    document.querySelector('section[aria-label="Image verification"]').dispatchEvent(
      new DragEvent('drop', { bubbles: true, dataTransfer: files }));
    const now = Date.now;
    window.clockOffset = 0;
    Date.now = () => now() + window.clockOffset;
  });
  await page.waitForSelector(verify);
  await page.click(verify);
  for (const verified of [5, 10, 15]) {
    await page.waitForFunction(n => document.body.innerText.includes(n + ' of 20 verified')
      && document.body.innerText.includes('Five checks per minute'), {}, verified);
    assert.equal(verificationUploads.length, 8 + verified);
    await page.evaluate(() => { window.clockOffset += 62000; });
  }
  await page.waitForFunction(() => document.body.innerText.includes('20 of 20 verified'));
  assert.equal(verificationUploads.length, 28);
  assert.equal(peak, 1);
  assert.equal(new Set(verificationUploads.slice(8).map(bytes => bytes.toString('base64'))).size, 20);
  console.log('PASS: 20 unique dropped images resume in four windows with no duplicate requests');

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
