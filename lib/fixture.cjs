'use strict';
// Follow-along fixture. Usage in your tests (or a shared fixtures file):
//
//   import { test as base, expect } from '@playwright/test';
//   import { withFollowAlong } from '@ochorocho/playwright-popcorn';
//   export const test = withFollowAlong(base);
//
// The project's own `test` is passed in, so this package never imports
// @playwright/test itself. Without PLAYWRIGHT_FOLLOW=1 (set by the
// playwright-popcorn CLI) it does nothing.

const fs = require('node:fs');
const path = require('node:path');
const { testKey } = require('./tests.cjs');

const viewerUrl = () => `http://localhost:${process.env.PLAYWRIGHT_FOLLOW_PORT || 9325}`;
const enabled = () => process.env.PLAYWRIGHT_FOLLOW === '1';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const warned = new Set();
function warnOnce(message) {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[follow-along] ${message}`);
}

// A missing viewer must not fail the test run, but it must not be silent either.
async function post(path, body, contentType) {
  const url = viewerUrl();
  try {
    await fetch(url + path, { method: 'POST', headers: { 'Content-Type': contentType }, body });
  } catch (e) {
    warnOnce(`Viewer not reachable at ${url} (${e.message}); live view disabled.`);
  }
}

function postStatus(testInfo, state) {
  return post('/event', JSON.stringify({
    title: testInfo.title,
    detail: `${testInfo.project.name} · ${state}`,
    key: testKey(testInfo.project.name, testInfo.file, testInfo.titlePath.slice(1)),
    state,
  }), 'application/json');
}

// Action decorations, passed to page.screencast.showActions(). Playwright
// waits `duration` before each action, so it adds to the slow-down.
// `style` and `cursor` need Playwright >= 1.64 / 1.61; older versions ignore them.
const ACCENT = '#ff2e88';
const DEFAULT_ACTIONS = {
  position: 'top-right',
  duration: 500,
  cursor: 'pointer',
  style: {
    highlight: `outline: 3px solid ${ACCENT}; outline-offset: 2px; border-radius: 4px; background: rgb(255 46 136 / 12%)`,
    point: `width: 24px; height: 24px; box-sizing: border-box; border-radius: 50%; border: 3px solid ${ACCENT}; background: rgb(255 46 136 / 35%)`,
  },
};

// Durations from the CLI (--highlight-duration, …) override the code's
// options for one run: 0 turns the feature off, any other value turns it on.
const DURATION_ENV = {
  actions: 'PLAYWRIGHT_HIGHLIGHT_DURATION',
  chapters: 'PLAYWRIGHT_CHAPTER_DURATION',
  results: 'PLAYWRIGHT_RESULT_DURATION',
};

function envDuration(env, feature) {
  const value = env[DURATION_ENV[feature]];
  if (value === undefined || value === '') return undefined;
  const ms = Number(value);
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

// Applies the CLI duration to options already merged with the defaults.
function withEnvDuration(resolved, defaults, env, feature) {
  const ms = envDuration(env, feature);
  if (ms === undefined) return resolved;
  if (ms === 0) return null;
  return { ...(resolved ?? defaults), duration: ms };
}

// `false` disables the decorations; otherwise options override the defaults,
// `style` key by key (an empty string turns one decoration off).
function resolveActions(actions, env = process.env) {
  const { style, ...rest } = actions || {};
  const resolved = actions === false ? null : { ...DEFAULT_ACTIONS, ...rest, style: { ...DEFAULT_ACTIONS.style, ...style } };
  return withEnvDuration(resolved, DEFAULT_ACTIONS, env, 'actions');
}

// Title card at the start of each test with a page. Playwright holds the
// test while it shows (plus a short fade), so keep it brief.
const DEFAULT_CHAPTERS = { duration: 1500 };

function resolveChapters(chapters, env = process.env) {
  const resolved = chapters === false ? null : { ...DEFAULT_CHAPTERS, ...chapters };
  return withEnvDuration(resolved, DEFAULT_CHAPTERS, env, 'chapters');
}

// Title: the test; description: project › file › describe blocks.
function chapterFor(testInfo) {
  return {
    title: testInfo.title,
    description: [testInfo.project.name, ...testInfo.titlePath.slice(0, -1)].filter(Boolean).join(' › '),
  };
}

// Card with the outcome at the end of each test with a page. It shows for
// the test delay, at least `duration`.
const DEFAULT_RESULTS = { duration: 1000 };

function resolveResults(results, env = process.env) {
  const resolved = results === false ? null : { ...DEFAULT_RESULTS, ...results };
  return withEnvDuration(resolved, DEFAULT_RESULTS, env, 'results');
}

const RESULT_LOOK = {
  passed: { label: 'Passed', color: '#45ba4b' },
  failed: { label: 'Failed', color: '#e5534b' },
  timedOut: { label: 'Timed out', color: '#e5534b' },
  skipped: { label: 'Skipped', color: '#9aa3b2' },
};

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const stripAnsi = (text) => text.replace(/\u001b\[[0-9;]*m/g, '');

// First lines of the error, without terminal colours.
function errorSummary(error) {
  if (!error?.message) return '';
  const text = stripAnsi(error.message).split('\n').slice(0, 6).join('\n').trim();
  return text.length > 400 ? `${text.slice(0, 399)}…` : text;
}

// HTML for page.screencast.showOverlay(); null for an interrupted run.
function resultCard(testInfo) {
  const look = RESULT_LOOK[testInfo.status];
  if (!look) return null;
  const error = errorSummary(testInfo.error);
  return `<style>
  .pp-result { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(2px); font-family: system-ui, -apple-system, sans-serif; }
  .pp-card { background: rgb(0 0 0 / 75%); border: 1px solid rgb(255 255 255 / 15%); border-top: 6px solid ${look.color}; border-radius: 16px; padding: 28px 44px; max-width: 640px; box-shadow: 0 8px 32px rgb(0 0 0 / 40%); text-align: center; }
  .pp-status { color: ${look.color}; font-size: 15px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
  .pp-title { color: #fff; font-size: 26px; font-weight: 600; margin-top: 8px; }
  .pp-error { color: rgb(255 255 255 / 80%); font: 13px/1.5 ui-monospace, monospace; margin-top: 16px; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
</style><div class="pp-result"><div class="pp-card"><div class="pp-status">${look.label}</div><div class="pp-title">${escapeHtml(testInfo.title)}</div>${error ? `<div class="pp-error">${escapeHtml(error)}</div>` : ''}</div></div>`;
}

// File name of a test's recording: project, file and titles, plus the retry.
function videoName(testInfo) {
  const parts = [testInfo.project.name, ...testInfo.titlePath].filter(Boolean);
  if (testInfo.retry) parts.push(`retry${testInfo.retry}`);
  const name = parts.join('-').replace(/[^\w.-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '');
  return `${name.slice(0, 200)}.webm`;
}

// Frame size and JPEG quality. --stream-size caps the size (frames never
// exceed the viewport); without it frames use the viewport size, because
// Playwright otherwise scales them to fit 800×800.
const DEFAULT_QUALITY = 70;

function streamOptions(env, viewport) {
  const [, width, height] = /^(\d+)x(\d+)$/.exec(env.PLAYWRIGHT_STREAM_SIZE ?? '') ?? [];
  const size = width > 0 && height > 0 ? { width: Number(width), height: Number(height) } : viewport ?? undefined;
  const quality = env.PLAYWRIGHT_STREAM_QUALITY ?? '';
  return { size, quality: /^\d+$/.test(quality) && Number(quality) <= 100 ? Number(quality) : DEFAULT_QUALITY };
}

const testDelay = () => Number(process.env.PLAYWRIGHT_TEST_DELAY || 0);

// Tests whose result card already reported the status and waited the test delay.
const finished = new WeakSet();

function withFollowAlong(baseTest, options = {}) {
  const actions = resolveActions(options.actions);
  const chapters = resolveChapters(options.chapters);
  const results = resolveResults(options.results);

  return baseTest.extend({
    // Stream the page to the viewer, with chapter and result cards and action highlights.
    page: async ({ page }, use, testInfo) => {
      if (!enabled()) {
        await use(page);
        return;
      }
      if (!page.screencast) {
        warnOnce('page.screencast needs Playwright >= 1.59; live view disabled.');
        await use(page);
        return;
      }

      // With --record, the screencast also saves a video (written on stop()).
      // Playwright silently skips it when the directory is missing.
      const recordDir = process.env.PLAYWRIGHT_RECORD_DIR;
      if (recordDir) fs.mkdirSync(recordDir, { recursive: true });
      // Drop frames while one is still being sent, so the stream never lags behind.
      let sending = false;
      await page.screencast.start({
        ...streamOptions(process.env, page.viewportSize()),
        path: recordDir ? path.join(recordDir, videoName(testInfo)) : undefined,
        onFrame: ({ data }) => {
          if (sending) return;
          sending = true;
          post('/frame', data, 'image/jpeg').finally(() => { sending = false; });
        },
      });
      if (actions) await page.screencast.showActions(actions);
      if (chapters) {
        const { title, description } = chapterFor(testInfo);
        await page.screencast.showChapter(title, { description, duration: chapters.duration });
      }

      await use(page);

      if (page.isClosed()) return;
      const card = results && resultCard(testInfo);
      if (card) {
        await postStatus(testInfo, testInfo.status);
        finished.add(testInfo);
        await page.screencast.showOverlay(card, { duration: Math.max(testDelay(), results.duration) })
          .catch((e) => warnOnce(`Result card not shown (${e.message}).`));
      }
      await page.screencast.stop();
    },

    // Runs for every test (also without a page): status updates and the delay between tests.
    followAlong: [async ({}, use, testInfo) => {
      if (!enabled()) {
        await use();
        return;
      }
      await postStatus(testInfo, 'running');
      await use();
      if (finished.has(testInfo)) return;
      await postStatus(testInfo, testInfo.status);

      const delay = testDelay();
      if (delay > 0) await sleep(delay);
    }, { auto: true }],
  });
}

module.exports = {
  withFollowAlong, resolveActions, DEFAULT_ACTIONS, resolveChapters, DEFAULT_CHAPTERS, chapterFor,
  resolveResults, DEFAULT_RESULTS, resultCard, videoName, streamOptions,
};
