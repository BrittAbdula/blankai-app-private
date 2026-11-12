// Run with: node tests/imageProcessor.browser.mjs
import assert from 'node:assert/strict';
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
      const webResult = await processWebImage(webp);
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
} finally {
  await browser?.close();
  await server.close();
}
