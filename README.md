# Gamefile Check

Audit a single-file HTML game before sending it to someone who may have no connection. Replay mouse clicks, touch taps and key presses in portrait, landscape and desktop layouts. Open one local report to see **which screen broke, at what size, and why**.

[Инструкция на русском](README.ru.md) · [Download ZIP](https://github.com/senia969/gamefile-check/archive/refs/heads/main.zip) · [Releases](https://github.com/senia969/gamefile-check/releases) · [Report a finding](https://github.com/senia969/gamefile-check/issues/new?template=bug.md)

![Three stages of a touch-only canvas game in one offline report](docs/touch.png)

## First run

Use Node.js 22 or newer and npm in the extracted repository. Installation needs internet access. Check only trusted HTML files.

```sh
npm ci
npx playwright install chromium
npm run demo
```

Open the printed `reports/run-…/index.html`. The demo starts a mission, collects a star using Enter and returns to the start screen. Expect **12/12 snapshots** and zero findings. Click any screenshot to enlarge it. Filter by size or show only snapshots with findings.

Try `npm run demo:broken` to see an intentionally failing build. It should exit with code 1. One missing image can trigger several findings, including the blocked request and a decoding error. The report also shows a startup exception, a page wider than its viewport and a button covered by an overlay.

## Try a touch-only canvas

Run `npm run demo:touch` after setup. Two beacons are painted inside a single canvas. The [scenario](examples/touch.json) taps the left beacon, then the right one. It verifies a visible status message after each tap. Expect **9/9 snapshots**, with both beacons lit at the end of each run.

```json
[
  { "name": "Light the west beacon", "tap": "#sky", "at": [0.25, 0.5], "expect": "#east" },
  { "name": "Light the east beacon", "tap": "#sky", "at": [0.75, 0.5], "expect": "#linked" }
]
```

- Use `at: [x, y]` with `tap` or `click`. Each number is a fraction from 0 inclusive to 1 exclusive, measured from the top left of the rendered padding box. For example, `[0.75, 0.5]` is three quarters across and halfway down. This works even when the canvas bitmap and its CSS size differ. Omit `at` for Playwright's default action point.
- Any `tap` in the scenario enables touch emulation for the entire run, including launch. The HTML report shows **Touch** and JSON includes `settings.touch`. A `click` still uses the mouse.
- Pick a stable target. Rotated elements, moving targets and multi-touch gestures are outside the scope of this check. Use a DOM status element for `expect` or inspect the snapshots yourself.

**Try it on your game.** Which tap failed only in landscape? [Share your result](https://github.com/senia969/gamefile-check/issues/new?template=field-test.md) with the browser, viewport and expected outcome. Keep private builds and reports on your machine.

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

Each step needs a name and at least one operation. Use at most one action per step. Choose `click` or `tap` with a unique selector, or `press` with a keyboard key or chord. Then an optional `wait` pauses for 0–5000 ms, and `expect` waits up to 3.5 seconds for a selector to be visible. Prefer an expected element over a fixed delay. A failed operation records the current screen and skips later steps in that viewport. Maximum 30 steps.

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
- The synthetic origin can behave differently from `file://`. Viewport emulation cannot measure physical touch, device performance or real GPU support. The layout scan cannot identify individual controls drawn inside a canvas or hidden in a shadow tree. This tool inspects the main document and sampled states only.
- Layout warnings use control centers and a 24 CSS pixel size threshold. Scrolling and decorative overlays can be intentional. Check the screenshots. A pass cannot certify that gameplay works.
- HTML executes code. Use your own trusted builds. Offline mode is not a security sandbox. Reports can include page text, errors, filenames and screenshots. Review them before sharing. The tool has no telemetry or upload step.

[View the original three-size report](docs/report.png) · [Contributing](CONTRIBUTING.md)

## Development

Run `npm test` after installing Chromium. See [the contributor guide](CONTRIBUTING.md) for WebKit and the optional manual CI workflow. To reproduce the included examples, use [the verification notes](docs/verification.md).

[MIT license](LICENSE)
