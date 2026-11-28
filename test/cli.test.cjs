'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { parseArgs, playwrightEnv } = require('../lib/cli.cjs');

const BIN = path.join(__dirname, '..', 'bin', 'playwright-popcorn.cjs');
const cwd = path.join(__dirname, 'project');

function cli(args, { env = {}, until } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, '--port=0', '--slow-mo=0', ...args], {
      cwd,
      env: { ...process.env, ...env },
    });
    let out = '';
    const onData = (c) => {
      out += c;
      if (until && out.includes(until)) {
        until = null;
        child.kill('SIGINT');
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('separates own options from playwright arguments', () => {
  const { options, args } = parseArgs(['-g', 'login', '--slow-mo=200', 'a.spec.ts:3', '--once', '--test-delay=5', '--host=0.0.0.0']);
  assert.deepEqual(args, ['-g', 'login', 'a.spec.ts:3']);
  assert.equal(options.slowMo, 200);
  assert.equal(options.testDelay, 5);
  assert.equal(options.host, '0.0.0.0');
  assert.equal(options.once, true);
});

test('uses defaults for following along', () => {
  const { options } = parseArgs([]);
  assert.deepEqual(options, { port: 9325, host: '127.0.0.1', slowMo: 1000, testDelay: 0, once: false, help: false, version: false });
});

test('passes durations to playwright only when given', () => {
  const { options } = parseArgs(['--highlight-duration=800', '--chapter-duration=0']);
  const env = playwrightEnv({ PATH: '/bin' }, options);
  assert.equal(env.PLAYWRIGHT_HIGHLIGHT_DURATION, '800');
  assert.equal(env.PLAYWRIGHT_CHAPTER_DURATION, '0');
  assert.equal('PLAYWRIGHT_RESULT_DURATION' in env, false);
  assert.equal(env.PATH, '/bin');
});

test('rejects invalid numbers', () => {
  assert.throws(() => parseArgs(['--result-duration=-1']), /--result-duration expects a non-negative integer/);
  assert.throws(() => parseArgs(['--slow-mo=abc']), /--slow-mo expects a non-negative integer, got 'abc'/);
  assert.throws(() => parseArgs(['--port']), /--port expects a non-negative integer/);
});

test('--once runs the tests and exits with their exit code', async () => {
  const ok = await cli(['--once', '-g', 'looped']);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /2 passed/);
  assert.match(ok.out, /Viewer received 0 frames/);

  const failed = await cli(['--once', '-g', 'looped'], { env: { POPCORN_FAIL: '2' } });
  assert.equal(failed.code, 1, failed.out);
  assert.match(failed.out, /1 failed/);
});

test('starts a first run with test arguments and stops on Ctrl+C', async () => {
  const { code, out } = await cli(['-g', 'looped 1'], { until: 'Run finished' });
  assert.equal(code, 0, out);
  assert.match(out, /Follow along at http:\/\/127\.0\.0\.1:\d+/);
  assert.match(out, /1 passed/);
  assert.match(out, /Stopping/);
});

test('rejects an invalid option', async () => {
  const { code, out } = await cli(['--test-delay=x']);
  assert.equal(code, 1);
  assert.match(out, /--test-delay expects a non-negative integer/);
});
