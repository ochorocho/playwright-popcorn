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

// `false` disables the decorations; otherwise options override the defaults,
// `style` key by key (an empty string turns one decoration off).
function resolveActions(actions) {
  if (actions === false) return null;
  const { style, ...rest } = actions || {};
  return { ...DEFAULT_ACTIONS, ...rest, style: { ...DEFAULT_ACTIONS.style, ...style } };
}

// Title card at the start of each test with a page. Playwright holds the
// test while it shows (plus a short fade), so keep it brief.
const DEFAULT_CHAPTERS = { duration: 1500 };

function resolveChapters(chapters) {
  if (chapters === false) return null;
  return { ...DEFAULT_CHAPTERS, ...chapters };
}

// Title: the test; description: project › file › describe blocks.
function chapterFor(testInfo) {
  return {
    title: testInfo.title,
    description: [testInfo.project.name, ...testInfo.titlePath.slice(0, -1)].filter(Boolean).join(' › '),
  };
}

function withFollowAlong(baseTest, options = {}) {
  const actions = resolveActions(options.actions);
  const chapters = resolveChapters(options.chapters);

  return baseTest.extend({
    // Stream the page to the viewer, with a chapter card and action highlights.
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

      // Drop frames while one is still being sent, so the stream never lags behind.
      let sending = false;
      // Frames at the viewport size; Playwright otherwise scales them to fit 800×800.
      await page.screencast.start({
        quality: 70,
        size: page.viewportSize() ?? undefined,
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

      if (!page.isClosed()) await page.screencast.stop();
    },

    // Runs for every test (also without a page): status updates and the delay between tests.
    followAlong: [async ({}, use, testInfo) => {
      if (!enabled()) {
        await use();
        return;
      }
      await postStatus(testInfo, 'running');
      await use();
      await postStatus(testInfo, testInfo.status);

      const delay = Number(process.env.PLAYWRIGHT_TEST_DELAY || 0);
      if (delay > 0) await sleep(delay);
    }, { auto: true }],
  });
}

module.exports = { withFollowAlong, resolveActions, DEFAULT_ACTIONS, resolveChapters, DEFAULT_CHAPTERS, chapterFor };
