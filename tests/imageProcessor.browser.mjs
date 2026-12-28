// Run with: node tests/imageProcessor.browser.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
const server = await createServer({ configFile: 'extension/vite.config.ts', server: { port: 0, host: '127.0.0.1', open: false, fs: { allow: [process.cwd()] } } });
await server.listen();
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const results = await page.evaluate(async (webModule) => {
    const { processImage: processWebImage } = await import(webModule);
    const { processImage } = await import('/src/lib/imageProcessor.ts');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, 8, 16);
    const source = async (mime) => new File([await new Promise(r => canvas.toBlob(r, mime))], `sample.${mime.split('/')[1]}`, { type: mime });
    const output = [];
    for (const mime of ['image/png', 'image/webp', 'image/jpeg']) {
      const file = await source(mime);
      const result = await processImage(file);
      const bitmap = await createImageBitmap(result.blob);
      ctx.clearRect(0, 0, 16, 16); ctx.drawImage(bitmap, 0, 0);
      const alpha = ctx.getImageData(12, 8, 1, 1).data[3];
      output.push({ mime, type: result.blob.type, name: result.cleanedName, quality: result.quality, alpha });
      ctx.clearRect(0, 0, 16, 16); ctx.fillRect(0, 0, 8, 16);
    }
    const webp = await source('image/webp');
    const native = HTMLCanvasElement.prototype.toBlob;
    try {
      HTMLCanvasElement.prototype.toBlob = function(callback) { native.call(this, callback, 'image/png'); };
      const fallback = await processImage(webp);
      output.push({ fallback: fallback.outputFormat, name: fallback.cleanedName, quality: fallback.quality });
      HTMLCanvasElement.prototype.toBlob = function(callback) { callback(new Blob([new Uint8Array([137,80,78,71])], { type: 'image/png' })); };
      try { await processImage(webp); output.push({ incompleteRejected: false }); }
      catch (error) { output.push({ incompleteRejected: error.message.includes('scan incomplete') }); }
      const webResult = await processWebImage(webp, { format: 'png', quality: 0.92 });
      output.push({ webIncompleteVerified: webResult.outputVerified });
    } finally { HTMLCanvasElement.prototype.toBlob = native; }
    return output;
  }, `/@fs${new URL("../client/src/lib/imageProcessor.ts", import.meta.url).pathname}`);
  assert.deepEqual(results, [
    { mime:'image/png', type:'image/png', name:'sample-clean.png', quality:null, alpha:0 },
    { mime:'image/webp', type:'image/webp', name:'sample-clean.webp', quality:92, alpha:0 },
    { mime:'image/jpeg', type:'image/jpeg', name:'sample-clean.jpg', quality:92, alpha:255 },
    { fallback:'png', name:'sample-clean.png', quality:null },
    { incompleteRejected:true },
    { webIncompleteVerified:false },
  ]);
  console.log('PASS: PNG/WebP transparency, JPEG output, encoder fallback, incomplete output rejection (extension and web)');

  // Website engine on real files: same-format cleaning must not change a pixel.
  const load = async name => ({ name: name.split('/').pop(), data: (await readFile(new URL(`../client/public/${name}`, import.meta.url))).toString('base64') });
  const fixtures = await Promise.all(['sample.jpg', 'examples/ai-label-crane.png', 'examples/ai-label-crane-preview.webp', 'sample.HEIC'].map(load));
  const web = await page.evaluate(async (webModule, fixtures) => {
    const { processImage, processImages } = await import(webModule);
    const files = fixtures.map(({ name, data }) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name));
    const pixels = async (blob, colorSpace = 'srgb') => {
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { colorSpace });
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const same = [];
    for (const file of files.slice(0, 3)) {
      const result = await processImage(file);
      const [a, b] = [await pixels(file), await pixels(result.blob)];
      same.push({ name: result.cleanedName, lossless: result.lossless, verified: result.outputVerified,
        identical: a.length === b.length && a.every((value, i) => value === b[i]) });
    }

    // Colours outside sRGB survive a format change.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d', { colorSpace: 'display-p3' });
    ctx.fillStyle = 'color(display-p3 1 0 0)'; ctx.fillRect(0, 0, 64, 64);
    const wide = new File([await new Promise(r => canvas.toBlob(r, 'image/jpeg', 1))], 'wide.jpg');
    const converted = await processImage(wide, { format: 'png', quality: 0.92 });
    const red = Array.from((await pixels(converted.blob, 'display-p3')).slice(0, 3));
    const smaller = await processImage(files[0], { format: 'jpeg', quality: 0.82 });

    const heic = await processImage(files[3]);
    const small = document.createElement('canvas');
    small.width = 64; small.height = 48;
    const smallCtx = small.getContext('2d', { colorSpace: 'display-p3' });
    smallCtx.imageSmoothingQuality = 'high';
    smallCtx.drawImage(await createImageBitmap(heic.blob), 0, 0, 64, 48);
    const green = Array.from(smallCtx.getImageData(0, 0, 64, 48).data).filter((_, i) => i % 4 === 1).sort((a, b) => a - b);
    const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const tones = [mean(green.slice(0, 307)), mean(green.slice(-307))];

    // A damaged file is reported on its own and the others still finish.
    const damaged = new File([(await files[0].arrayBuffer()).slice(0, 40)], 'damaged.jpg');
    const batch = await processImages([files[0], damaged, new File(['hello'], 'note.txt'), files[1]]);
    const broken = new File([], 'private-name.png');
    broken.arrayBuffer = () => Promise.reject(new Error('private read error'));
    const diagnostic = async (file, format = 'auto') =>
      (await processImages([file], { format, quality: 0.92 }))[0].diagnostic?.stage;
    const stages = [await diagnostic(broken), batch[1].diagnostic.stage, batch[2].diagnostic.stage];
    const canvasExport = HTMLCanvasElement.prototype.toBlob;
    const buffer = Blob.prototype.arrayBuffer;
    const reader = FileReader.prototype.readAsDataURL;
    try {
      HTMLCanvasElement.prototype.toBlob = cb => cb(null);
      stages.push(await diagnostic(files[2], 'png'));
      HTMLCanvasElement.prototype.toBlob = canvasExport;
      Blob.prototype.arrayBuffer = function() {
        return this instanceof File ? buffer.call(this) : Promise.reject(new Error('verification failed'));
      };
      stages.push(await diagnostic(files[2]));
      Blob.prototype.arrayBuffer = buffer;
      FileReader.prototype.readAsDataURL = () => { throw new Error('export failed'); };
      stages.push(await diagnostic(files[2]));
    } finally {
      HTMLCanvasElement.prototype.toBlob = canvasExport;
      Blob.prototype.arrayBuffer = buffer;
      FileReader.prototype.readAsDataURL = reader;
    }
    const cut = await processImage(new File([(await files[0].arrayBuffer()).slice(0, files[0].size / 2)], 'cut.jpg'));
    return {
      same, red, tones, stages, convertedLossless: converted.lossless,
      smaller: { lossless: smaller.lossless, quality: smaller.quality },
      heic: { name: heic.cleanedName, from: heic.convertedFrom, lossless: heic.lossless, verified: heic.outputVerified, size: `${heic.width}x${heic.height}` },
      batch: batch.map(item => 'result' in item ? 'cleaned' : item.error),
      cutNotes: cut.notes.length,
    };
  }, `/@fs${new URL("../client/src/lib/imageProcessor.ts", import.meta.url).pathname}`, fixtures);
  assert.deepEqual(web.stages, ['read', 'decode', 'scan', 'encode', 'verify', 'export']);
  console.log('PASS: read, decode, scan, encode, verify and export failures classified separately');
  assert.deepEqual(web.same, ['sample-clean.jpg', 'ai-label-crane-clean.png', 'ai-label-crane-preview-clean.webp']
    .map(name => ({ name, lossless: true, verified: true, identical: true })));
  assert.ok(web.red[0] >= 250 && web.red[1] <= 5 && web.red[2] <= 5, `wide-gamut red became ${web.red}`);
  assert.equal(web.convertedLossless, false);
  assert.deepEqual(web.smaller, { lossless: false, quality: 82 });
  assert.equal(web.heic.name, 'sample-clean.jpg');
  assert.ok(web.heic.from === 'HEIC' && !web.heic.lossless && web.heic.verified, JSON.stringify(web.heic));
  assert.deepEqual(web.batch, ['cleaned', 'The picture could not be opened. The file may be damaged.', 'This is not a JPG, PNG, WebP, HEIC or AVIF image.', 'cleaned']);
  // Reference levels come from the macOS decoder; limited-range decoding misses both by more than 8.
  assert.ok(Math.abs(web.tones[0] - 31) < 4 && Math.abs(web.tones[1] - 193) < 4, `HEIC tones ${web.tones}`);
  assert.equal(web.cutNotes, 1);
  console.log('PASS: identical pixels for JPG, PNG and WebP, wide colour, HEIC conversion, damaged files isolated (web)');
} finally {
  await browser?.close();
  await server.close();
}
