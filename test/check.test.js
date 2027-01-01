import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { options, checkpoints, viewports } from '../src/options.js';
import { launch, audit } from '../src/audit.js';
import { save } from '../src/report.js';

let browser, dir;
const engine = process.env.TEST_BROWSER || 'chromium';
const codes = report => new Set(report.frames.flatMap(frame => frame.issues.map(i => i.code)));
const run = async (file, ...args) => audit(await options([file, '--browser', engine,
  '--sizes','360x800','--settle','100', ...args]), browser);
async function fixture(name, source) {
  const file = join(dir, name + '.html');
  await writeFile(file, '<!doctype html><meta charset="utf-8">' + source);
  return file;
}
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'gamefile-test-'));
  browser = await launch(engine);
});
after(async () => {
  await browser?.close();
  if (dir) await rm(dir, { recursive:true, force:true });
});

test('reject invalid dimensions, actions and unknown options', async () => {
  for (const value of ['0x0','1x2','640,320','5000x500','400x-20']) assert.throws(() => viewports(value));
  assert.equal(viewports('320x568,320x568').length, 1);
  for (const steps of [null, [{}], [{ name:'a', wait:-1 }], [{name:'a', key:'bad'}],
    [{name:'a', click:'#go', press:'Enter'}]]) assert.throws(() => checkpoints(steps));
  await assert.rejects(options(['test.html','--oops']));
  await assert.rejects(options(['test.html','--settle','99999']));
  await assert.rejects(options(['test.html','--browser','unknown']));
});

test('complete a mission independently in both orientations', async () => {
  const result = await run('examples/orbit.html','--steps','examples/play.json',
    '--sizes','360x800,800x360','--no-storage','--no-webgl');
  assert.deepEqual(result.summary,{errors:0,warnings:0,failed:false,captured:8,planned:8});
  assert.equal(result.frames.at(-1).name,'Replay');
  assert.ok(result.frames.every(f => f.shot.length > 2000));
});

test('detect blocked asset, broken image, exception, overflow and occlusion', async () => {
  const result = await run('examples/broken.html');
  assert.ok(result.summary.failed);
  for (const code of ['DEPENDENCY','BROKEN_IMAGE','JS_ERROR','OVERFLOW_X','OBSCURED'])
    assert.ok(codes(result).has(code), code);
});

test('flag small and offscreen controls while ignoring hidden and disabled ones', async () => {
  const file = await fixture('tiny', '<button style="height:16px;width:16px"></button>' +
    '<button hidden>Hidden</button><button disabled>Disabled</button>' +
    '<button style="position:fixed;top:-50px">Other</button>');
  const report = await run(file);
  assert.equal(report.frames[0].controls,2);
  assert.equal(report.summary.failed,false);
  assert.ok(codes(report).has('SMALL_TARGET') && codes(report).has('OUTSIDE'));
  assert.equal((await run(file,'--strict')).summary.failed,true);
});

test('block external dependencies and redact request paths and queries', async () => {
  const file = await fixture('remote', '<p>Online</p><script>fetch("https://assets.invalid/secret?token=private").catch(()=>{})</script>');
  const result = await run(file,'--no-images');
  assert.ok(codes(result).has('DEPENDENCY'));
  assert.doesNotMatch(JSON.stringify(result), /secret|token=private/);
});

test('intercept WebSocket connections without contacting a server', async () => {
  const file = await fixture('socket', '<p>Socket</p><script>new WebSocket("wss://socket.invalid/room")</script>');
  assert.ok(codes(await run(file)).has('SOCKET'));
});

test('expose storage and graphics fallbacks independently', async () => {
  const file = await fixture('fallback', `<p>Ready</p><script>
    try { localStorage.setItem('test','1'); } catch { console.error('storage missing'); }
    const canvas = document.createElement('canvas');
    if (!canvas.getContext('webgl2')) console.error('graphics missing');
  </script>`);
  const result = await run(file,'--no-storage','--no-webgl','--no-images');
  const messages = result.frames[0].issues.map(i => i.message);
  assert.ok(messages.includes('storage missing') && messages.includes('graphics missing'));
  assert.ok(!(await run(file)).frames[0].issues.some(i => i.message === 'storage missing'));
});

test('a failed step skips subsequent actions for its viewport', async () => {
  const config = await options(['examples/orbit.html','--browser',engine,'--sizes','360x800',
    '--no-images','--settle','0']);
  config.steps = checkpoints([{name:'Bad',click:'['},{name:'Skipped',click:'#start'}]);
  const result = await audit(config, browser);
  assert.equal(result.summary.planned,3);
  assert.equal(result.summary.captured,2);
  assert.ok(codes(result).has('STEP_FAILED'));
  assert.equal(result.frames[0].shot,null);
});

test('escape game data, filter reports and zoom a snapshot offline', async () => {
  const file = await fixture('escape', '<p>ok</p><script>console.error("<img src=x onerror=alert(1)>")</script>');
  const report = await run(file,'--sizes','360x800,800x360');
  const path = await save(report,dir);
  assert.notEqual(await save(report,dir),path);
  assert.doesNotMatch(await readFile(path,'utf8'), /<img src=x/);
  const json = JSON.parse(await readFile(join(path,'..','report.json'),'utf8'));
  assert.equal(json.file,'escape.html');
  assert.ok(!('shot' in json.frames[0]));
  const page = await browser.newPage({offline:true});
  try {
    page.setDefaultTimeout(4000);
    await page.goto(pathToFileURL(resolve(path)).href);
    assert.equal(await page.locator('article').count(),2);
    await page.locator('nav button').nth(1).click();
    assert.equal(await page.locator('article:visible').count(),1);
    await page.locator('figure button:visible').click();
    assert.ok(await page.locator('dialog').isVisible());
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({state:'hidden'});
  } finally { await page.close(); }
});

test('CLI reports successful, failed and invalid runs with distinct exit codes', async () => {
  const cli = (...args) => promisify(execFile)(process.execPath, ['src/cli.js', ...args,
    '--out',dir,'--browser',engine,'--no-images','--sizes','320x568']);
  assert.match((await cli('examples/orbit.html')).stdout, /PASS 1\/1/);
  await assert.rejects(cli('examples/broken.html'), e => e.code === 1 && e.stdout.includes('FAIL'));
  await assert.rejects(cli('missing.html'), e => e.code === 2);
});

test('validate normalized points and mutually exclusive actions', () => {
  const valid = {name:'Fire', tap:'canvas', at:[0,0.99]};
  assert.deepEqual(checkpoints([valid]), [valid]);
  assert.doesNotThrow(() => checkpoints([{name:'Ready', wait:0}]));
  for (const extra of [{at:[1,0]}, {at:[-0.1,0]}, {at:[0.5]}, {at:[0,'1']},
    {at:[0,Infinity]}, {at:null}, {at:'top'}, {press:'Enter'}, {click:'button'}])
    assert.throws(() => checkpoints([{...valid, ...extra}]), /Invalid step 1/);
  assert.throws(() => checkpoints([{name:'Wait', wait:1, at:[0,0]}]));
});

test('tap a scaled canvas with a real touch event in each emulated viewport', async () => {
  const result = await run('examples/beacons.html','--steps','examples/touch.json',
    '--sizes','320x568,844x390,1280x720','--strict','--no-images');
  assert.deepEqual(result.summary,{errors:0,warnings:0,failed:false,captured:9,planned:9});
  assert.equal(result.settings.touch,true);
  assert.equal(result.frames.at(-1).name,'Light the east beacon');
  const path = await save(result,dir);
  assert.match(await readFile(path,'utf8'), /Touch/);
  const data = JSON.parse(await readFile(join(path,'..','report.json'),'utf8'));
  assert.equal(data.settings.touch,true);
});

test('mouse clicks use fractions of the rendered box without enabling touch', async () => {
  const file = await fixture('mouse', `<canvas width="1200" height="800"
    style="width:60vw;height:30vh;border:8px solid"></canvas><p hidden>Collected</p>
    <script>document.querySelector('canvas').onpointerdown = e => {
      if(e.pointerType === 'mouse' && Math.abs(e.offsetX - 0.45*innerWidth)<3 &&
         Math.abs(e.offsetY - 0.075*innerHeight)<3) document.querySelector('p').hidden=false;
    }</script>`);
  const config = await options([file,'--browser',engine,'--sizes','360x800,800x360','--no-images']);
  config.steps = checkpoints([{name:'Collect',click:'canvas',at:[0.75,0.25],expect:'p'}]);
  const result = await audit(config,browser);
  assert.equal(result.settings.touch,false);
  assert.equal(result.summary.errors,0);
  assert.equal(result.summary.captured,4);
});

test('a failed action identifies its own target instead of a later expectation', async () => {
  const config = await options(['examples/orbit.html','--browser',engine,'--sizes','360x800','--no-images']);
  config.steps = checkpoints([{name:'Bad',click:'[',expect:'#unrelated'}]);
  const result = await audit(config,browser);
  const failure = result.frames[1].issues.find(i => i.code==='STEP_FAILED');
  assert.match(failure.message,/click \[/);
  assert.doesNotMatch(failure.message,/unrelated/);
});
