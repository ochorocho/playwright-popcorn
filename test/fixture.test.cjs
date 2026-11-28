'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveActions, DEFAULT_ACTIONS, resolveChapters, DEFAULT_CHAPTERS, chapterFor,
  resolveResults, DEFAULT_RESULTS, resultCard, videoName, streamOptions,
} = require('../lib/fixture.cjs');

test('uses the default action decorations without options', () => {
  assert.deepEqual(resolveActions(undefined, {}), DEFAULT_ACTIONS);
});

test('shows a highlight and a point marker by default', () => {
  const { style } = resolveActions({}, {});
  assert.ok(style.highlight && style.point);
});

test('overrides action options and merges style key by key', () => {
  const actions = resolveActions({ duration: 1000, style: { point: '' } }, {});
  assert.deepEqual(actions, {
    ...DEFAULT_ACTIONS,
    duration: 1000,
    style: { highlight: DEFAULT_ACTIONS.style.highlight, point: '' },
  });
});

test('turns action decorations off with false', () => {
  assert.equal(resolveActions(false, {}), null);
});

test('uses the default chapter options without options', () => {
  assert.deepEqual(resolveChapters(undefined, {}), DEFAULT_CHAPTERS);
});

test('overrides the chapter duration', () => {
  assert.deepEqual(resolveChapters({ duration: 3000 }, {}), { duration: 3000 });
});

test('turns chapters off with false', () => {
  assert.equal(resolveChapters(false, {}), null);
});

test('titles the chapter with the test and describes where it lives', () => {
  const testInfo = { title: 'looped 1', project: { name: 'chromium' }, titlePath: ['demo.spec.cjs', 'looped', 'looped 1'] };
  assert.deepEqual(chapterFor(testInfo), { title: 'looped 1', description: 'chromium › demo.spec.cjs › looped' });
});

test('leaves an unnamed project out of the chapter description', () => {
  const testInfo = { title: 'with page', project: { name: '' }, titlePath: ['demo.spec.cjs', 'with page'] };
  assert.equal(chapterFor(testInfo).description, 'demo.spec.cjs');
});

test('uses the default result card options without options', () => {
  assert.deepEqual(resolveResults(undefined, {}), DEFAULT_RESULTS);
});

test('turns result cards off with false', () => {
  assert.equal(resolveResults(false, {}), null);
});

test('shows a passed test with its title', () => {
  const html = resultCard({ title: 'saves the form', status: 'passed' });
  assert.match(html, /Passed/);
  assert.match(html, /saves the form/);
  assert.doesNotMatch(html, /pp-error"/);
});

test('shows the error of a failed test without terminal colours', () => {
  const html = resultCard({ title: 't', status: 'failed', error: { message: '\u001b[31mexpect(received).toBe(expected)\u001b[39m' } });
  assert.match(html, /Failed/);
  assert.match(html, /<div class="pp-error">expect\(received\)\.toBe\(expected\)<\/div>/);
});

test('escapes the title and the error', () => {
  const html = resultCard({ title: '<b>x</b>', status: 'failed', error: { message: '<img src=x>' } });
  assert.doesNotMatch(html, /<b>x<\/b>|<img/);
  assert.match(html, /&#60;b&#62;x&#60;\/b&#62;/);
});

test('shortens a long error to its first lines', () => {
  const message = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
  const html = resultCard({ title: 't', status: 'failed', error: { message } });
  assert.match(html, /line 5/);
  assert.doesNotMatch(html, /line 6/);
});

test('shows no result card for an interrupted test', () => {
  assert.equal(resultCard({ title: 't', status: 'interrupted' }), null);
});

test('a CLI duration overrides the duration from the code', () => {
  const env = { PLAYWRIGHT_HIGHLIGHT_DURATION: '900' };
  assert.equal(resolveActions({ duration: 200 }, env).duration, 900);
  assert.equal(resolveChapters({ duration: 200 }, { PLAYWRIGHT_CHAPTER_DURATION: '900' }).duration, 900);
  assert.equal(resolveResults({ duration: 200 }, { PLAYWRIGHT_RESULT_DURATION: '900' }).duration, 900);
});

test('a CLI duration of 0 turns a feature off', () => {
  assert.equal(resolveActions({}, { PLAYWRIGHT_HIGHLIGHT_DURATION: '0' }), null);
  assert.equal(resolveChapters({}, { PLAYWRIGHT_CHAPTER_DURATION: '0' }), null);
  assert.equal(resolveResults({}, { PLAYWRIGHT_RESULT_DURATION: '0' }), null);
});

test('a CLI duration turns a feature on that the code turned off', () => {
  assert.deepEqual(resolveChapters(false, { PLAYWRIGHT_CHAPTER_DURATION: '800' }), { ...DEFAULT_CHAPTERS, duration: 800 });
  assert.deepEqual(resolveActions(false, { PLAYWRIGHT_HIGHLIGHT_DURATION: '800' }), { ...DEFAULT_ACTIONS, duration: 800 });
});

test('ignores an invalid CLI duration', () => {
  assert.deepEqual(resolveResults(undefined, { PLAYWRIGHT_RESULT_DURATION: 'abc' }), DEFAULT_RESULTS);
});

test('names a recording after project, file and titles', () => {
  const testInfo = { project: { name: 'chromium' }, titlePath: ['forms/contact.spec.ts', 'contact form', 'saves it: "ok"'], retry: 0 };
  assert.equal(videoName(testInfo), 'chromium-forms-contact.spec.ts-contact-form-saves-it-ok.webm');
});

test('adds the retry to the recording name', () => {
  const testInfo = { project: { name: '' }, titlePath: ['a.spec.ts', 'works'], retry: 2 };
  assert.equal(videoName(testInfo), 'a.spec.ts-works-retry2.webm');
});

test('streams at the viewport size and quality 70 by default', () => {
  assert.deepEqual(streamOptions({}, { width: 1280, height: 720 }), { size: { width: 1280, height: 720 }, quality: 70 });
});

test('takes the frame size and quality from the CLI', () => {
  const env = { PLAYWRIGHT_STREAM_SIZE: '640x360', PLAYWRIGHT_STREAM_QUALITY: '40' };
  assert.deepEqual(streamOptions(env, { width: 1280, height: 720 }), { size: { width: 640, height: 360 }, quality: 40 });
});

test('ignores an invalid frame size or quality', () => {
  const env = { PLAYWRIGHT_STREAM_SIZE: '0x360', PLAYWRIGHT_STREAM_QUALITY: '101' };
  assert.deepEqual(streamOptions(env, { width: 1280, height: 720 }), { size: { width: 1280, height: 720 }, quality: 70 });
});

test("leaves the size to Playwright when the page has no viewport", () => {
  assert.equal(streamOptions({}, null).size, undefined);
});
