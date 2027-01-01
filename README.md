# Gamefile Check

Audit a single-file HTML game before sending it to someone who may have no connection. Replay the same steps in portrait, landscape and desktop layouts. Open one local report to see **which screen broke, at what size, and why**.

[Инструкция на русском](README.ru.md) · [Example scenario](examples/play.json) · [Contributing](CONTRIBUTING.md)

![Offline report comparing the same game at three viewport sizes](docs/report.png)

## First run

Use Node.js 22 or newer and npm in the extracted repository. Installation needs internet access. Check only trusted HTML files.

```sh
npm ci
npx playwright install chromium
npm run demo
```

Open the printed `reports/run-…/index.html`. The demo starts a mission, collects a star using Enter and returns to the start screen. Expect **12/12 snapshots** and zero findings. Click any screenshot to enlarge it. Filter by size or show only snapshots with findings.

Try `npm run demo:broken` to see an intentionally failing build. It should exit with code 1. One missing image can trigger several findings, including the blocked request and a decoding error. The report also shows a startup exception, a page wider than its viewport and a button covered by an overlay.

## Check your game

```sh
node src/cli.js ./my-game.html
node src/cli.js ./my-game.html --sizes 320x568,844x390 --no-storage --no-webgl
node src/cli.js examples/orbit.html --steps examples/play.json --strict --out reports/orbit
```

For WebKit run `npx playwright install webkit` and add `--browser webkit`. For an installed Google Chrome use `--browser chrome`. The default is Playwright Chromium. On Linux, Playwright may also require system libraries.

### Replay a route through your game

Pass a JSON array with `--steps`. A launch check always runs first. Each viewport starts with fresh state. Actions within that viewport share state.

```json
[
  { "name": "Start mission", "click": "#start", "expect": "#signal" },
  { "name": "Collect star", "press": "Enter", "expect": "#again" },
  { "name": "Replay", "click": "#again", "expect": "#start" }
]
```

Each step needs a name and at least one operation. Use either `click` (a unique Playwright locator string) or `press` (a keyboard key or chord). Then an optional `wait` pauses for 0–5000 ms, and `expect` waits up to 3.5 seconds for a selector to be visible. Prefer an expected element over a fixed delay. A failed operation records the current screen and skips later steps in that viewport. Maximum 30 steps.

| Option | Effect |
| --- | --- |
| `--sizes 360x800,800x360,1280x720` | Default CSS viewports. Up to 12, each dimension 96–4096 px. |
| `--settle 250` | Time in ms after loading or each step, 0–5000. Increase for slow animations. |
| `--no-storage` | Simulate denied access to localStorage and sessionStorage. |
| `--no-webgl` | Make HTML canvas WebGL and WebGL2 context requests return null. |
| `--no-images` | Omit screenshots. Image checks still run. |
| `--strict` | Fail on warnings too. |
| `--out DIR` | Create a unique run folder under DIR. Default is `reports`. |

### Reading the results

| Severity | Finding codes |
| --- | --- |
| Error | `JS_ERROR`, `CONSOLE_ERROR`, `DEPENDENCY`, `SOCKET`, `DIALOG`, `POPUP`, `BROKEN_IMAGE`, `OVERFLOW_X`, `STEP_FAILED` |
| Warning | `OBSCURED`, `SMALL_TARGET`, `OUTSIDE`, `SCROLL_Y`, `EMPTY_VIEW`, `IMAGE_PENDING`, `EVENT_LIMIT` |

Exit **0** means the configured checks passed, **1** means findings crossed the threshold, and **2** means the audit could not complete. A sibling `report.json` contains settings, browser version, summary and per-step findings without screenshot bytes. Identical messages in a snapshot share a count. The summary counts distinct findings per snapshot.

### Scope and privacy

- The CLI reads one local HTML file into memory. Playwright serves that document at a synthetic HTTPS origin with the browser context offline. Service workers are blocked. The runner intercepts HTTP requests and WebSockets. Separate images, scripts and hosted fonts will fail by design. No local server is needed.
- The synthetic origin can behave differently from `file://`. Viewport emulation cannot measure physical touch, device performance or real GPU support. Controls drawn inside a canvas or hidden in a shadow tree need manual checks. This tool inspects the main document and sampled states only.
- Layout warnings use control centers and a 24 CSS pixel size threshold. Scrolling and decorative overlays can be intentional. Check the screenshots. A pass cannot certify that gameplay works.
- HTML executes code. Use your own trusted builds. Offline mode is not a security sandbox. Reports can include page text, errors, filenames and screenshots. Review them before sharing. The tool has no telemetry or upload step.

## Development

Run `npm test` after installing Chromium. See [the contributor guide](CONTRIBUTING.md) for WebKit and the optional manual CI workflow. To reproduce the included examples, use [the verification notes](docs/verification.md).

[MIT license](LICENSE)
