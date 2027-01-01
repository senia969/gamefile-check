import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const dim = v => v.width + '×' + v.height;
const advice = {
  DEPENDENCY: 'Bundle this resource into the HTML or remove its network request.',
  SOCKET: 'Check the offline path before starting a multiplayer connection.',
  BROKEN_IMAGE: 'Check the image source, MIME type and embedded data.',
  IMAGE_PENDING: 'Wait for the image or raise --settle before judging it.',
  JS_ERROR: 'Reproduce this step with the browser console open.',
  CONSOLE_ERROR: 'Check for a related resource error in this snapshot.',
  OVERFLOW_X: 'Check minimum widths, padding and fixed-size canvases.',
  SCROLL_Y: 'Confirm that scrolling is intentional on this screen.',
  OUTSIDE: 'Check the safe area, responsive layout and any intended scrolling.',
  SMALL_TARGET: 'Check whether the control is easy to tap at this size.',
  OBSCURED: 'Inspect overlays, stacking order and pointer events.',
  STEP_FAILED: 'Check the selector, focus and expected screen. Later steps were skipped.',
  EMPTY_VIEW: 'Inspect the screenshot or add a selector for the first playable screen.'
};
const css = `
*{box-sizing:border-box}body{margin:0;background:#f3f5f8;color:#182843;font:15px/1.5 system-ui,sans-serif}
main,header{width:min(1200px,93%);margin:auto}header{display:flex;align-items:center;gap:12px;padding:24px 0 18px;font-size:19px;font-weight:780;letter-spacing:-.04em}
header time{margin-left:auto;font:12px ui-monospace,monospace;letter-spacing:0;color:#52637b}
svg{color:#c3fd70;background:#182843;padding:5px;border-radius:10px;width:36px;height:36px}
section{padding:26px 30px;background:#152039;color:white;border-radius:20px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:20px}
h1,h2,p{margin:0}h1{font-size:clamp(23px,3vw,34px);letter-spacing:-.045em;line-height:1.3;margin:10px 0 6px}
h1,h2,li{overflow-wrap:anywhere}section p,small{font-size:13px;color:#bccbe1}small{color:#52637b}
section>div{min-width:0}dl{display:flex;gap:32px;margin:0}dl div{display:flex;flex-direction:column-reverse}dd{font:650 30px/1.3 system-ui;margin:0;letter-spacing:-.04em}
dt{font-size:13px;color:#bccbe1}strong,b{display:inline-block;font:700 11px/1.5 ui-monospace,monospace;letter-spacing:.07em;padding:3px 8px;border-radius:6px;white-space:nowrap}
.pass{background:#d9f7e8;color:#115e45}section .pass{background:#c3fd70;color:#163920}.warning{background:#ffedc7;color:#854409}.error{background:#ffe0db;color:#a02720}
nav{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:26px 0 18px}
button{color:inherit;cursor:pointer;background:white;font:600 13px system-ui;border:1px solid #d6dfe8;padding:9px 14px;border-radius:10px}
button[aria-pressed=true]{color:white;background:#1f3557;border-color:#1f3557}
button:hover{border-color:#556987}label{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:14px}
input{width:17px;height:17px;accent-color:#1f3557}
#grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:18px}
article{border:1px solid #dce3ed;background:white;border-radius:16px;overflow:hidden}
article>div{padding:16px 18px}h2{font-size:17px;letter-spacing:-.02em;margin-top:3px}
.row{display:flex;align-items:center;justify-content:space-between;gap:6px}
figure{margin:0;background:#e6eaf1;padding:14px}figure button{display:block;width:100%;padding:0;border:none;background:none;cursor:zoom-in}
img{display:block;width:100%;height:220px;object-fit:contain}
ul{list-style:none;padding:0 18px 10px;margin:0}li{padding:10px 0;border-top:1px solid #edf0f5;font-size:13px}b{margin-right:5px}
footer{padding:24px 0;color:#556880;font-size:13px}dialog{border:none;border-radius:16px;padding:12px;background:#f3f5f8}dialog::backdrop{background:#121c32cd}
dialog img{width:86vw;height:76vh}form{text-align:right;margin-bottom:8px}
@media(max-width:650px){section{padding:19px}dl{gap:20px}dd{font-size:23px}header time{display:none}label{margin:5px 0}nav{gap:6px}button{padding:8px}article>div{padding:12px 14px}}
@media print{nav,dialog{display:none}article{break-inside:avoid}*{print-color-adjust:exact}}`;

function card(frame) {
  const { issues, name, step, controls, images, shot } = frame;
  const level = issues.some(i => i.level === 'error') ? 'error' : issues.length ? 'warning' : 'pass';
  const picture = shot ? `<figure><button aria-label="Enlarge ${esc(name)} ${dim(frame)}">
    <img alt="${esc(name)} at ${dim(frame)}" src="data:image/jpeg;base64,${shot.toString('base64')}"></button></figure>` : '';
  const findings = issues.map(i => `<li><b class="${i.level}">${esc(i.code)}</b> ${esc(i.message)}${i.count > 1 ? ' (×' + i.count + ')' : ''}${advice[i.code] ? '<br><small>' + esc(advice[i.code]) + '</small>' : ''}</li>`).join('');
  return `<article data-size="${dim(frame)}" data-level="${level}">
  <div><div class="row"><small>${dim(frame)} · Step ${step}</small><strong class="${level}">${level.toUpperCase()}</strong></div>
  <h2>${esc(name)}</h2></div>${picture}
  <div><small>${controls} control${controls === 1 ? '' : 's'} · ${images} image${images === 1 ? '' : 's'}</small></div>
  ${findings ? '<ul>' + findings + '</ul>' : ''}</article>`;
}

export function render(report) {
  const { file, summary: s, settings, browser, version, created } = report;
  const flags = [browser + ' ' + version, 'Offline', settings.touch && 'Touch', settings.noStorage && 'Storage off',
    settings.noWebGL && 'WebGL off', settings.strict && 'Strict'].filter(Boolean).join(' · ');
  const filters = ['All sizes', ...settings.viewports.map(dim)].map((size, idx) =>
    `<button data-size="${idx ? size : ''}" aria-pressed="${!idx}">${size}</button>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <title>${esc(file)} | Gamefile Check</title><style>${css}</style>
  <header><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3H3v4m14-4h4v4M3 17v4h4m10 0h4v-4M6 12l4 4 8-8"/></svg>
  Gamefile Check <time>${esc(created.slice(0,16).replace('T',' '))} UTC</time></header>
  <main><section><div><strong class="${s.failed ? 'error' : 'pass'}">${s.failed ? 'FAIL' : 'PASS'}</strong>
  <h1>${esc(file)}</h1><p>${esc(flags)}</p></div>
  <dl><div><dt>Snapshots</dt><dd>${s.captured}/${s.planned}</dd></div><div><dt>Errors</dt><dd>${s.errors}</dd></div><div><dt>Warnings</dt><dd>${s.warnings}</dd></div></dl></section>
  <nav aria-label="Filter results">${filters}<label><input id="findings" type="checkbox"> Only with findings</label></nav>
  <div id="grid">${report.frames.toSorted((a, b) => a.step - b.step).map(card).join('')}</div>
  <p id="empty" hidden>No snapshots match these filters.</p>
  <footer>Emulated viewports · Each size starts in a fresh browser context. Findings are counted once per distinct message per snapshot.</footer>
  </main>
  <dialog aria-label="Snapshot"><form method="dialog"><button>Close ×</button></form><img alt=""></dialog>
  <script>
  const filters = document.querySelectorAll('nav button');
  const box = document.querySelector('#findings');
  let chosen = '';
  function show() {
    for (const btn of filters) btn.setAttribute('aria-pressed', btn.dataset.size === chosen);
    for (const el of document.querySelectorAll('article')) {
      el.hidden = (chosen && el.dataset.size !== chosen) || (box.checked && el.dataset.level === 'pass');
    }
    document.querySelector('#empty').hidden = !!document.querySelector('article:not([hidden])');
  }
  for (const btn of filters) btn.onclick = () => { chosen = btn.dataset.size; show(); };
  box.onchange = show;
  const dialog = document.querySelector('dialog');
  for (const btn of document.querySelectorAll('figure button')) btn.onclick = () => {
    const source = btn.querySelector('img'), target = dialog.querySelector('img');
    target.src = source.src; target.alt = source.alt; dialog.showModal();
  };
  </script></html>`;
}

export async function save(report, out) {
  await mkdir(out, { recursive: true });
  const dir = await mkdtemp(join(out, 'run-'));
  const target = join(dir, 'index.html');
  const data = { ...report, frames: report.frames.map(({shot, ...frame}) => frame) };
  await writeFile(join(dir, 'report.json'), JSON.stringify(data, null, 2) + '\n');
  await writeFile(target, render(report));
  return target;
}
