import { chromium, webkit } from 'playwright';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { inspect, simulate } from './inspect.js';

const entry = 'https://gamefile.invalid/index.html';
const engines = { chromium, chrome: chromium, webkit };

function brief(text) {
  return String(text).replace(/(?:https?|wss?):\/\/[^\s]+/gi, url => {
    try { return new URL(url).origin; } catch { return '[URL]'; }
  }).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 200);
}

export async function launch(engine) {
  return engines[engine].launch(engine === 'chrome' ? { channel: 'chrome' } : {});
}

async function pointerAction(locator, kind, at) {
  if (!at) return locator[kind]();
  await locator.waitFor({ state: 'visible' });
  await locator.scrollIntoViewIfNeeded();
  // Playwright positions start at the padding box. Canvas bitmap pixels
  // can be very different from the dimensions used for input.
  const position = await locator.evaluate((el, [x, y]) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const width = rect.width - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
    const height = rect.height - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth);
    if (!(width > 0 && height > 0)) throw new Error('Empty target box');
    return { x: Math.floor(width * x), y: Math.floor(height * y) };
  }, at);
  return locator[kind]({ position });
}

async function probe(browser, html, size, opts, touch) {
  const context = await browser.newContext({
    viewport: size, offline: true, serviceWorkers: 'block', acceptDownloads: false,
    deviceScaleFactor: 1, hasTouch: touch
  });
  const results = [];
  let events = [];
  function record(code, message) {
    if (events.length < 100) events.push({ level: 'error', code, message: brief(message) });
    else if (events.length === 100)
      events.push({ level: 'warning', code: 'EVENT_LIMIT', message: 'Further browser events omitted.' });
  }
  try {
    await context.addInitScript(simulate, { noStorage: opts.noStorage, noWebGL: opts.noWebGL });
    const page = await context.newPage();
    page.setDefaultTimeout(3500);
    page.on('pageerror', e => record('JS_ERROR', e.message));
    page.on('console', m => { if (m.type() === 'error') record('CONSOLE_ERROR', m.text()); });
    page.on('dialog', async d => {
      record('DIALOG', d.type() + ' dismissed.');
      await d.dismiss().catch(() => {});
    });
    context.on('page', popup => {
      record('POPUP', 'A new tab was closed.');
      popup.close().catch(() => {});
    });
    await context.routeWebSocket(/.*/, ws => {
      record('SOCKET', 'Blocked WebSocket to ' + ws.url());
      ws.close();
    });
    await context.route('**/*', route => {
      const req = route.request();
      if (req.url() === entry && req.isNavigationRequest() && req.frame() === page.mainFrame())
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
      if (/^(data|blob):/.test(req.url())) return route.continue();
      record('DEPENDENCY', 'Blocked ' + req.resourceType() + ' from ' + req.url());
      return route.abort('blockedbyclient');
    });
    await page.goto(entry, { waitUntil: 'domcontentloaded', timeout: 15000 });
    for (const [index, step] of [{ name: 'Launch' }, ...opts.steps].entries()) {
      let stopped = false;
      let action = '';
      try {
        if (step.click || step.tap) {
          const kind = step.tap ? 'tap' : 'click';
          action = kind + ' ' + step[kind] + (step.at ? ' at ' + step.at.join(',') : '');
          await pointerAction(page.locator(step[kind]), kind, step.at);
        }
        if (step.press) {
          action = 'press ' + step.press;
          await page.keyboard.press(step.press);
        }
        if (step.wait) await page.waitForTimeout(step.wait);
        if (step.expect) {
          action = 'expect ' + step.expect;
          await page.locator(step.expect).waitFor({ state: 'visible' });
        }
      } catch (e) {
        record('STEP_FAILED', action + ' — ' + e.message.split('\n')[0]);
        stopped = true;
      }
      await page.waitForTimeout(opts.settle);
      const measured = await page.evaluate(inspect);
      const shot = opts.images ? await page.screenshot({ type: 'jpeg', quality: 78, timeout: 8000 }) : null;
      const issues = new Map();
      for (const finding of [...events, ...measured.issues]) {
        const key = JSON.stringify(finding);
        if (issues.has(key)) issues.get(key).count++;
        else issues.set(key, { ...finding, count: 1 });
      }
      results.push({ ...size, step: index, name: step.name, controls: measured.controls,
        images: measured.images, issues: [...issues.values()], shot });
      events = [];
      if (stopped) break;
    }
  } finally { await context.close(); }
  return results;
}

export async function audit(opts, providedBrowser) {
  const html = await readFile(opts.file, 'utf8');
  const browser = providedBrowser || await launch(opts.browser);
  const frames = [];
  const touch = opts.steps.some(step => step.tap);
  try {
    for (const size of opts.sizes) frames.push(...await probe(browser, html, size, opts, touch));
    const issues = frames.flatMap(row => row.issues);
    const errors = issues.filter(i => i.level === 'error').length;
    const warnings = issues.length - errors;
    const failed = errors > 0 || (opts.strict && warnings > 0);
    return {
      schema: 1, file: basename(opts.file), created: new Date().toISOString(),
      browser: opts.browser, version: browser.version(),
      settings: { touch, viewports: opts.sizes, strict: opts.strict, settle: opts.settle,
        noStorage: opts.noStorage, noWebGL: opts.noWebGL, screenshots: opts.images },
      summary: { errors, warnings, failed, captured: frames.length,
        planned: opts.sizes.length * (opts.steps.length + 1) },
      frames
    };
  } finally {
    if (!providedBrowser) await browser.close();
  }
}
