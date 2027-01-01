# Contributing to Gamefile Check

A small HTML file that reproduces a missed bug or a false alarm is a useful contribution. Use the issue template. Include the browser, viewport and CLI command. Share only files you own and have permission to publish. Remove private names, URLs and screenshots.

For a code change, add a focused regression case in `test/check.test.js`. Check the failure on the old version and the fix on the new version. Run the existing suite from the repository root.

```sh
npm ci
npx playwright install chromium webkit
npm test
TEST_BROWSER=webkit npm test
```

On PowerShell, set `$env:TEST_BROWSER = 'webkit'` before running `npm test`. The GitHub workflow can also be started manually. It runs Chromium and WebKit on Linux.

- Keep findings deterministic. Explain any expected differences across browsers.
- Add a stable issue code, a user-facing explanation and a test for each new check.
- Keep the report independent of hosted assets and telemetry.
- Keep untrusted games and generated reports out of the repository.
