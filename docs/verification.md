# Reproduce the checks

Use the locked dependencies from the repository root. Start with `npm ci`, then `npx playwright install chromium webkit`.

| Command | Expected result |
| --- | --- |
| `npm run demo` | Four snapshots per viewport. The last visible button says “Start mission”. |
| `npm run demo:broken` | Exit 1. Each viewport reports a missing resource, a broken image, a script error, horizontal overflow and an obscured control. Browser console output can vary. |
| `node src/cli.js examples/orbit.html --steps examples/play.json --browser webkit --no-storage --no-webgl --strict` | Exit 0. The sample uses neither storage nor WebGL. |
| `node src/cli.js examples/orbit.html --sizes 0x0` | Exit 2 with an input error. |

The tests run against local fixtures. Coverage includes input validation, independent viewport state, keyboard and pointer actions, DOM layout checks, denied network access, disabled storage and graphics, skipped steps, HTML escaping, report filtering, zoom and process exit codes. The report preview in the README is from the included Orbit example.

Use `npm test` for Chromium or `TEST_BROWSER=webkit npm test` on a POSIX shell. Screenshot generation is optional. The tests verify observations and flow instead of pixel-for-pixel snapshots.
