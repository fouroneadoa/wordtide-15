// render-shots.mjs — render the 4 WORDTIDE screenshots with headless Chromium.
// Run: node render-shots.mjs
// Serves game/ on 127.0.0.1:8123, loads each ?shot= URL, waits for the page
// to set document.title = 'READY' (main.js draws the frame, then signals),
// and screenshots the canvas to screenshots/N-*.jpg (JPEG, quality 82).
// Every frame is 1280x480 and must come out <= 256 KiB.
import { createServer } from 'node:http';
import { readFile, mkdir, stat } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'game');
const SHOTS = JSON.parse(await readFile(new URL('./shots.json', import.meta.url), 'utf8'));

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1:8123');
    let path = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = join(ROOT, decodeURIComponent(path));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(404);
    res.end('not found');
  }
});

await new Promise((resolve) => server.listen(8123, '127.0.0.1', resolve));

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1'],
});
try {
  await mkdir('screenshots', { recursive: true });
  for (const shot of SHOTS.shots) {
    const page = await browser.newPage({ viewport: SHOTS.viewport });
    await page.goto(shot.url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.title === 'READY', null, { timeout: 15000 });
    await page.screenshot({ path: shot.file, type: 'jpeg', quality: 82 });
    const size = (await stat(shot.file)).size;
    console.log(`${shot.file}: ${(size / 1024).toFixed(1)} KiB ${size <= 256 * 1024 ? 'OK' : 'TOO BIG'}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log('done');
