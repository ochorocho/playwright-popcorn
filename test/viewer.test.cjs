'use strict';
// Integration tests: a real Playwright run of test/project.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createViewer } = require('../lib/viewer.cjs');

const cwd = path.join(__dirname, 'project');
let viewer;
let base;
let output = '';

async function post(url, body) {
  const res = await fetch(base + url, { method: 'POST', body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

async function waitForRunEnd() {
  for (;;) {
    const status = await (await fetch(`${base}/status`)).json();
    if (!status.running) return status;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function keyOf(title) {
  const { tests } = await (await fetch(`${base}/tests`)).json();
  return tests.find((t) => t.titles.at(-1) === title).key;
}

before(async () => {
  viewer = createViewer({
    cwd,
    env: { ...process.env, PLAYWRIGHT_SLOWMO: '0' },
    onOutput: (text) => { output += text; },
  });
  base = `http://127.0.0.1:${await viewer.listen(0)}`;
});

after(() => viewer.close());

test('serves the viewer page', async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Playwright follow-along/);
});

test('the viewer page has a favicon', async () => {
  const html = await (await fetch(base)).text();
  assert.match(html, /<link rel="icon" href="data:image\/svg\+xml,/);
});

test('lists the tests', async () => {
  const list = await (await fetch(`${base}/tests`)).json();
  assert.deepEqual(list.projects, ['chromium']);
  assert.deepEqual(list.errors, []);
  assert.deepEqual(list.tests.map((t) => t.titles.join(' › ')), ['with page', 'without page', 'looped › looped 1', 'looped › looped 2']);
});

test('runs a single test that shares its line with another', async () => {
  output = '';
  const res = await post('/run', { tests: [await keyOf('looped 2')] });
  assert.equal(res.status, 202);
  assert.equal(res.body.running, true);

  const status = await waitForRunEnd();
  assert.equal(status.exitCode, 0);
  assert.equal(status.status.title, 'looped 2');
  assert.equal(status.status.state, 'passed');
  assert.match(output, /1 passed/);
});

test('streams the page of a test to the viewer', async () => {
  await post('/run', { tests: [await keyOf('with page')] });
  const status = await waitForRunEnd();
  assert.equal(status.exitCode, 0);
  assert.ok(status.frames > 0, `expected frames, got ${status.frames}`);
});

// Width and height from the first JPEG start-of-frame marker.
function jpegSize(buffer) {
  for (let i = 2; i < buffer.length - 9; i++) {
    if (buffer[i] === 0xff && buffer[i + 1] >= 0xc0 && buffer[i + 1] <= 0xc2) {
      return { width: buffer.readUInt16BE(i + 7), height: buffer.readUInt16BE(i + 5) };
    }
  }
  return null;
}

// Size of the latest frame on the viewer's MJPEG stream.
async function streamedFrameSize(url) {
  const res = await fetch(`${url}/stream`);
  const reader = res.body.getReader();
  let data = Buffer.alloc(0);
  while (data.indexOf(Buffer.from([0xff, 0xd9])) < 0) data = Buffer.concat([data, (await reader.read()).value]);
  await reader.cancel();
  return jpegSize(data.subarray(data.indexOf(Buffer.from([0xff, 0xd8]))));
}

test('streams frames at the viewport size', async () => {
  await post('/run', { tests: [await keyOf('with page')] });
  await waitForRunEnd();
  assert.deepEqual(await streamedFrameSize(base), { width: 1280, height: 720 });
});

test('rejects unknown tests and a second run', async () => {
  assert.equal((await post('/run', { tests: ['nope'] })).status, 400);
  assert.equal((await post('/run', { tests: [] })).status, 400);

  await post('/run', {});
  assert.equal((await post('/run', {})).status, 409);
  await waitForRunEnd();
});

test('stops a run', async () => {
  assert.equal((await post('/stop')).status, 409);
  await post('/run', {});
  assert.equal((await post('/stop')).status, 202);
  const status = await waitForRunEnd();
  assert.notEqual(status.exitCode, 0);
});

test('replays the output of the current run to new event clients', async () => {
  const res = await fetch(`${base}/events`);
  const reader = res.body.getReader();
  let text = '';
  while (!text.includes('event: output-all')) text += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  assert.match(text, /event: run\ndata: \{"running":false/);
  assert.match(text, /event: output-all\ndata: ".*Run finished/);
});

test('streams frames at the size given by --stream-size', async () => {
  const small = createViewer({ cwd, env: { ...process.env, PLAYWRIGHT_SLOWMO: '0', PLAYWRIGHT_STREAM_SIZE: '640x360' } });
  const url = `http://127.0.0.1:${await small.listen(0)}`;
  try {
    const { tests } = await (await fetch(`${url}/tests`)).json();
    await fetch(`${url}/run`, { method: 'POST', body: JSON.stringify({ tests: [tests.find((t) => t.titles.at(-1) === 'with page').key] }) });
    while ((await (await fetch(`${url}/status`)).json()).running) await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(await streamedFrameSize(url), { width: 640, height: 360 });
  } finally {
    await small.close();
  }
});

test('scales the live view up and shows it fullscreen with the title bar', async () => {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 2400, height: 1400 } });
    await page.goto(base, { waitUntil: 'domcontentloaded' }); // the MJPEG stream never finishes loading
    // The image box fills the area (object-fit keeps the frame's aspect ratio inside it),
    // so it grows past the 1280px frames instead of staying at their pixel size.
    const shown = await page.locator('main img').evaluate((i) => i.getBoundingClientRect().width);
    assert.ok(shown > 1280, `expected the image wider than 1280px, got ${shown}px`);

    await page.click('#fullscreen');
    await page.waitForFunction(() => document.fullscreenElement?.id === 'stage');
    assert.equal(await page.evaluate(() => document.fullscreenElement.contains(document.getElementById('title'))), true);

    await page.keyboard.press('f');
    await page.waitForFunction(() => !document.fullscreenElement);
  } finally {
    await browser.close();
  }
});
