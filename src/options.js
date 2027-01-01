import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';

export const help = `Gamefile Check • audit a trusted, standalone HTML game

node src/cli.js GAME.html [options]

  --sizes WxH,...    default 360x800,800x360,1280x720
  --steps FILE       JSON checkpoints (examples/play.json or examples/touch.json)
  --browser ENGINE   chromium (default), webkit or chrome
  --settle MS        pause before each snapshot, 0–5000 (default 250)
  --out DIR          create a new run directory here (default reports)
  --no-storage       make localStorage and sessionStorage unavailable
  --no-webgl         simulate unavailable WebGL contexts
  --strict           warnings also fail the run
  --no-images        omit screenshots from the HTML report
  --help             show this help

Exit codes: 0 pass, 1 findings, 2 invalid input or incomplete audit.`;

export function viewports(input) {
  const values = input.split(',');
  if (values.length > 12) throw Error('At most 12 viewports per run.');
  return [...new Set(values)].map(value => {
    const pair = /^([1-9]\d{1,3})x([1-9]\d{1,3})$/.exec(value);
    if (!pair || pair.slice(1).some(n => n < 96 || n > 4096))
      throw Error('Expected sizes like 360x800,800x360 (96–4096 px).');
    return { width: Number(pair[1]), height: Number(pair[2]) };
  });
}

export function checkpoints(input) {
  if (!Array.isArray(input) || input.length > 30) throw Error('Steps must be an array of up to 30 objects.');
  return input.map((item, index) => {
    const bad = () => { throw Error('Invalid step ' + (index + 1) + '. See examples/play.json.'); };
    if (!item || Array.isArray(item) || typeof item !== 'object') bad();
    for (const [key, val] of Object.entries(item)) {
      if (!['name','click','tap','at','expect','press','wait'].includes(key)) bad();
      if (key === 'at') {
        if (!Array.isArray(val) || val.length !== 2 ||
            !val.every(n => Number.isFinite(n) && n >= 0 && n < 1)) bad();
      } else if (key === 'wait') {
        if (!Number.isInteger(val) || val < 0 || val > 5000) bad();
      } else if (typeof val !== 'string' || !val.trim() || val.length > 300) bad();
    }
    const actions = [item.click, item.tap, item.press].filter(Boolean);
    if (!item.name || actions.length > 1 || (item.at && !item.click && !item.tap) ||
        (!actions.length && !item.expect && item.wait === undefined)) bad();
    return item;
  });
}

export async function options(args) {
  const string = { type: 'string' }, flag = { type: 'boolean' };
  const { values: v, positionals } = parseArgs({ args, allowPositionals: true, options: {
    sizes: string, steps: string, browser: string, settle: string, out: string,
    strict: flag, 'no-storage': flag, 'no-webgl': flag, 'no-images': flag,
    help: { type: 'boolean', short: 'h' }
  }});
  if (v.help) return null;
  if (positionals.length !== 1 || !/\.html?$/i.test(positionals[0]))
    throw Error('Provide exactly one local .html or .htm file. Try --help.');
  const browser = v.browser ?? 'chromium';
  if (!['chromium','chrome','webkit'].includes(browser)) throw Error('Unknown browser. Try --help.');
  if (v.settle !== undefined && (!/^\d+$/.test(v.settle) || Number(v.settle) > 5000))
    throw Error('Expected --settle between 0 and 5000 ms.');
  return {
    file: positionals[0], browser, out: v.out ?? 'reports',
    sizes: viewports(v.sizes ?? '360x800,800x360,1280x720'),
    steps: v.steps === undefined ? [] : checkpoints(JSON.parse(await readFile(v.steps, 'utf8'))),
    settle: Number(v.settle ?? 250), strict: !!v.strict, images: !v['no-images'],
    noStorage: !!v['no-storage'], noWebGL: !!v['no-webgl']
  };
}
