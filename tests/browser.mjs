import {required} from '../src/web/setup.js';
import {gunzipSync} from 'node:zlib';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Verify the actual release payload without using any Flash files.
const html = await readFile(resolve(root,'dist/index.html'),'utf8');
const encoded = html.match(/<script id="game-data"[^>]*>([^<]+)<\/script>/)[1];
const payload = gunzipSync(Buffer.from(encoded,'base64'));
const length = payload.readUInt32LE(0);
const index = JSON.parse(payload.toString('utf8',4,4+length));
assert.deepEqual(Object.keys(index).sort(),['app.js','game.wasm']);
assert.equal(payload.byteLength,4+length+index['app.js'][1]+index['game.wasm'][1]);
assert.doesNotMatch(html,/data:(?:image|audio|font)\//i);

const browser = await chromium.launch({headless: true});
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    const name = path.replace(/^\/TankTrouble\//, '') || 'index.html';
    if (name !== 'index.html') {
      response.writeHead(404).end(); return;
    }
    response.writeHead(200, {'Content-Type': name.endsWith('.html') ? 'text/html' : 'text/plain'});
    response.end(await readFile(resolve(root, 'dist', name)));
  } catch { response.writeHead(404).end(); }
});
await new Promise(ready => server.listen(0, '127.0.0.1', ready));

const sourceDirectory = process.env.CLASSIC_SWF_DIR;
const hosted = `http://127.0.0.1:${server.address().port}/TankTrouble/`;
const direct = pathToFileURL(resolve(root, 'dist/index.html')).href;

async function offlineContext(options) {
  const context = await browser.newContext(options);
  await context.route(/^https?:/, route => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(hosted)) return route.continue();
    if (url.origin === 'https://classic.tanktrouble.com' && /^\/(images\/menu\w+\.png|favicon\.ico)$/.test(url.pathname))
      return route.fulfill({status:200, contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="50" height="53"/>'});
    return route.abort();
  });
  return context;
}

async function provide(page, file) {
  await page.waitForFunction(name => document.querySelector('#file-name')?.textContent === name, file.name);
  assert.equal(await page.locator('#setup a').getAttribute('href'),file.url);
  await page.locator('#setup input').setInputFiles(resolve(sourceDirectory,file.name));
}

async function checkSetup(url) {
  const context = await offlineContext({viewport:{width:375,height:740}});
  const page = await context.newPage(), requests = [];
  page.on('request', request => requests.push(request));
  await page.goto(url);
  await page.waitForSelector('#setup');
  assert.equal(await page.title(),'TankTrouble Classic');
  assert.equal(await page.locator('link[rel=icon]').getAttribute('href'),'https://classic.tanktrouble.com/favicon.ico');
  assert.equal(await page.locator('#setup a').getAttribute('href'),required[0].url);
  assert.equal(await page.locator('#game').isVisible(),false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const picker = page.locator('#setup input');
  await picker.setInputFiles({name:required[0].name, mimeType:'application/octet-stream',buffer:Buffer.alloc(required[0].size)});
  await page.locator('#setup [role=alert]').waitFor({state:'visible'});
  assert.equal(await page.locator('#file-name').textContent(), required[0].name);
  if (sourceDirectory) {
    // Drop a renamed file, verify progress survives a reload, then finish by picker.
    const bytes = await readFile(resolve(sourceDirectory,required[0].name));
    await page.evaluate(encoded => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], 'renamed.swf'));
      document.querySelector('#setup').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer}));
    }, bytes.toString('base64'));
    await page.getByRole('heading',{name:required[1].name}).waitFor();
    await page.reload();
    for (const file of required.slice(1)) await provide(page,file);
    await page.waitForFunction(() => window.tankTrouble);
    await page.reload();
    await page.waitForFunction(() => window.tankTrouble);
    assert.equal(await page.locator('#setup').count(),0);
    // A corrupt file and a missing one must be the only steps shown next time.
    await page.evaluate(([bad,missing]) => new Promise((resolve,reject) => {
      const open = indexedDB.open('TankTrouble-Classic');
      open.onsuccess = () => {
        const tx = open.result.transaction('movies','readwrite');
        tx.objectStore('movies').put(new Uint8Array(bad.size),bad.name);
        tx.objectStore('movies').delete(missing.name);
        tx.oncomplete = () => {open.result.close(); resolve();};
        tx.onabort = () => reject(tx.error);
      };
    }), [required[1],required[3]]);
    await page.reload();
    await provide(page,required[1]);
    await provide(page,required[3]);
    await page.waitForFunction(() => window.tankTrouble);
  }
  assert.ok(requests.every(r => r.method() === 'GET' && !r.url().endsWith('.swf')), 'no uploads or automatic movie downloads');
  await context.close();
  console.log('Passed setup at ' + url);
}

try {
  for (const url of [hosted,direct]) await checkSetup(url);
  const context = await offlineContext();
  await context.addInitScript(() => Object.defineProperty(window,'indexedDB',{value:undefined}));
  const page = await context.newPage();
  await page.goto(hosted);
  await page.getByText(/Browser storage is unavailable/).waitFor();
  if (sourceDirectory) {
    for (const file of required) await provide(page,file);
    await page.waitForFunction(() => window.tankTrouble);
    await page.reload();
    await page.getByRole('heading',{name:required[0].name}).waitFor();
  }
  await context.close();
  if (!sourceDirectory) console.log('Set CLASSIC_SWF_DIR for successful imports and gameplay checks.');
  else await gameplay();
} finally {
  await browser.close();
  await new Promise(done => server.close(done));
}

async function gameplay() {
  for (const url of [direct,hosted]) {
    const context = await offlineContext({viewport: {width: 1100, height: 1000}});
    await context.addInitScript(() => {
      window.audioStarts = 0;
      const Base = window.AudioContext;
      window.AudioContext = class extends Base {
        createBufferSource() {
          const node = super.createBufferSource(), start = node.start.bind(node);
          node.start = (...args) => { window.audioStarts++; return start(...args); };
          return node;
        }
      };
    });
    const page = await context.newPage(), errors = [], failures = [], downloads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => failures.push(request.url()));
    page.on('response', response => { if (response.status() >= 400) failures.push(response.url()); });
    page.on('request', request => { if (/^https?:/.test(request.url())) downloads.push(request.url()); });

    for (const mode of [2, 1, 3]) {
      await page.goto(url + '?seed=42');
      if (mode === 2) for (const file of required) await provide(page,file);
      await page.waitForFunction(() => window.tankTrouble);
      assert.equal(await page.evaluate(() => window.audioStarts), 0, 'sound waits for interaction');
      await page.locator('#stage-settings').click();
      await page.locator(`[data-mode="${mode}"]`).click();
      if (mode !== 1) await page.keyboard.press('KeyQ');
      await page.keyboard.press('KeyM');
      if (mode === 3) await page.locator('#joining').click({position: {x: 350, y: 330}});
      await page.waitForFunction(() => window.tankTrouble.snapshot().settingsOpen);
      assert.equal(await page.getByLabel('Frag bomb', {exact: true}).isChecked(), mode !== 1);
      await page.getByLabel('More fair mouse control', {exact: true}).check({force: true});
      await page.getByRole('button', {name: 'Defaults', exact: true}).click();
      await page.waitForTimeout(170);
      assert.equal(await page.getByLabel('More fair mouse control', {exact: true}).isChecked(), false);
      await page.getByRole('button', {name: 'Play', exact: true}).click();
      await page.waitForFunction(() => window.tankTrouble.snapshot().frame > 5);
      const before = await page.evaluate(() => window.tankTrouble.snapshot().tanks[0].angle);
      const key = mode === 1 ? 'ArrowRight' : 'KeyF';
      await page.keyboard.down(key); await page.waitForTimeout(170); await page.keyboard.up(key);
      assert.notEqual(await page.evaluate(() => window.tankTrouble.snapshot().tanks[0].angle), before);
      assert.ok(await page.evaluate(() => window.audioStarts > 0), 'decoded audio plays');
    }
    await page.setViewportSize({width: 390, height: 844});
    await page.goto(url); await page.waitForFunction(() => window.tankTrouble);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await page.getByRole('link', {name: 'GitHub', exact: true}).getAttribute('href'), 'https://github.com/nlevi-dev/TankTrouble');
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    assert.ok(downloads.every(u=>u.startsWith(hosted)||u.startsWith('https://classic.tanktrouble.com/images/')||u.endsWith('/favicon.ico')));
    console.log(`Passed: ${url.startsWith('file:') ? 'direct HTML opening' : 'static hosting under /TankTrouble/'}`);
    await context.close();
  }

  // Settings block the stage while leaving the surrounding page interactive.
  for (const viewport of [{width: 1920, height: 1080}, {width: 2560, height: 1080}, {width: 3440, height: 1440}]) {
    const context = await offlineContext({viewport});
    const page = await context.newPage();
    await page.goto(direct + '?seed=42');
    for (const file of required) await provide(page,file);
    await page.waitForFunction(() => window.tankTrouble);
    const stage = await page.locator('#game').boundingBox();
    assert.ok(stage.y + stage.height + 38 <= viewport.height, 'stage and footer fit the viewport');
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'ultrawide layout has no vertical overflow');
    assert.ok(Math.abs(stage.width / stage.height - 712 / 490) < 0.001, 'stage preserves the original proportions');
    if (viewport.width === 1920) assert.equal(stage.width, 1260, 'ordinary widescreen keeps the original width');

    await page.locator('#stage-settings').click();
    await page.locator('[data-mode="3"]').click();
    await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyM');
    await page.locator('#joining').click({position: {x: 350, y: 330}});
    await page.waitForFunction(() => window.tankTrouble.snapshot().settingsOpen);
    const paused = await page.evaluate(() => window.tankTrouble.snapshot().frame);
    await page.evaluate(() => {
      window.newsClicks = 0;
      document.querySelector('#menu a[aria-label="News"]').addEventListener('click', event => {
        event.preventDefault(); window.newsClicks++;
      });
    });
    await page.getByRole('link', {name: 'News', exact: true}).click({timeout: 3000});
    assert.equal(await page.evaluate(() => window.newsClicks), 1, 'News receives clicks while settings are open');
    await page.mouse.move(10, 80); await page.mouse.click(10, 80);
    const outside = await page.evaluate(() => window.tankTrouble.snapshot());
    assert.ok(outside.pointer.x < 0, 'mouse position is tracked outside the stage');
    assert.equal(outside.pointer.fire, 0, 'outside clicks never fire');
    assert.equal(outside.frame, paused, 'outside input leaves settings paused');

    const screenshot = await page.screenshot({clip: {x: stage.x, y: stage.y + stage.height * 410 / 490,
      width: stage.width, height: stage.height * 80 / 490}});
    const scorePixels = await page.evaluate(async encoded => {
      const binary = atob(encoded), bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], {type: 'image/png'}));
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, image.width, image.height).data;
      const counts = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 100 && data[i + 1] < data[i] / 2 && data[i + 2] < data[i] / 2) counts[0]++;
        if (data[i + 1] > 100 && data[i] < data[i + 1] / 2 && data[i + 2] < data[i + 1] / 2) counts[1]++;
        if (data[i + 2] > 100 && data[i] < data[i + 2] / 2 && data[i + 1] < data[i + 2] / 2) counts[2]++;
      }
      return counts;
    }, screenshot.toString('base64'));
    assert.ok(scorePixels.every(count => count > 100), 'all three colored tank scoreboards remain visible');

    await page.setViewportSize({width: viewport.width - 100, height: viewport.height - 100});
    const panel = await page.locator('#settings-dialog').boundingBox();
    const resized = await page.locator('#game').boundingBox();
    assert.ok(Math.abs(panel.x - resized.x - resized.width * 206.3 / 712) < 1, 'settings stays aligned on resize');
    await page.getByRole('button', {name: 'Play', exact: true}).click();
    await page.waitForFunction(() => !window.tankTrouble.snapshot().settingsOpen && window.tankTrouble.snapshot().frame > 5);
    const box = await page.locator('#game').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    assert.equal(await page.evaluate(() => window.tankTrouble.snapshot().pointer.fire), 1, 'inside press fires');
    await page.mouse.move(10, 80);
    assert.equal(await page.evaluate(() => window.tankTrouble.snapshot().pointer.fire), 0, 'dragging outside stops fire');
    await page.mouse.up();
    console.log(`Passed: settings input, scoreboards and layout at ${viewport.width}×${viewport.height}`);
    await context.close();
  }

  for (const deviceScaleFactor of [1, 1.25, 2]) {
    const context = await offlineContext({viewport: {width: 1100, height: 1000}, deviceScaleFactor});
    await context.addInitScript(() => {
      window.scoreTextBounds = new Map();
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...rest) {
        if (this.canvas.id === 'game' && this.font.includes('14px') && /^(Player [123]|Laika)$/.test(text)) {
          const metrics = this.measureText(text), transform = this.getTransform();
          window.scoreTextBounds.set(text, {bottom: (y + metrics.actualBoundingBoxDescent) * transform.d,
            canvasHeight: this.canvas.height});
        }
        return original.call(this, text, x, y, ...rest);
      };
    });
    const page = await context.newPage();
    await page.goto(direct + '?seed=42');
    for (const file of required) await provide(page,file);
    await page.waitForFunction(() => window.tankTrouble);
    await page.locator('#stage-settings').click();
    await page.locator('[data-mode="3"]').click();
    await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyM');
    await page.locator('#joining').click({position: {x: 350, y: 330}});
    await page.waitForFunction(() => window.tankTrouble.snapshot().settingsOpen);
    const bounds = await page.evaluate(() => Array.from(window.scoreTextBounds.values()));
    assert.equal(bounds.length, 3);
    assert.ok(bounds.every(label => label.bottom <= label.canvasHeight - 1), 'score descenders fit inside the canvas');
    assert.ok(await page.evaluate(() => {
      const canvas = document.querySelector('#game'), transform = canvas.getContext('2d').getTransform();
      return Math.abs(transform.a * 712 - canvas.width) < 0.001 &&
        Math.abs(transform.d * 490 - canvas.height) < 0.001;
    }), 'the full logical stage maps onto the rounded backing canvas');
    console.log(`Passed: bottom-edge text and canvas bounds at display scale ${deviceScaleFactor}`);
    await context.close();
  }
}
