#!/usr/bin/env node
import { options, help } from './options.js';
import { audit } from './audit.js';
import { save } from './report.js';

async function main() {
  const opts = await options(process.argv.slice(2));
  if (!opts) return console.log(help);
  const report = await audit(opts);
  const target = await save(report, opts.out);
  for (const frame of report.frames) {
    const size = frame.width + 'x' + frame.height;
    for (const i of frame.issues)
      console.log([size, frame.name, i.level, i.code, i.message].join(' • ').replace(/[\x00-\x1f\x7f]/g, ' '));
  }
  const { failed, errors, warnings, captured, planned } = report.summary;
  console.log(failed ? 'FAIL' : 'PASS', captured + '/' + planned, 'snapshots,', errors, 'errors,', warnings, 'warnings');
  console.log('Report:', target);
  if (failed) process.exitCode = 1;
}

main().catch(e => {
  console.error('Gamefile Check:', e.message);
  process.exitCode = 2;
});
