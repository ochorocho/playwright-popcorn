'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveActions, DEFAULT_ACTIONS, resolveChapters, DEFAULT_CHAPTERS, chapterFor } = require('../lib/fixture.cjs');

test('uses the default action decorations without options', () => {
  assert.deepEqual(resolveActions(undefined), DEFAULT_ACTIONS);
});

test('shows a highlight and a point marker by default', () => {
  const { style } = resolveActions({});
  assert.ok(style.highlight && style.point);
});

test('overrides action options and merges style key by key', () => {
  const actions = resolveActions({ duration: 1000, style: { point: '' } });
  assert.deepEqual(actions, {
    ...DEFAULT_ACTIONS,
    duration: 1000,
    style: { highlight: DEFAULT_ACTIONS.style.highlight, point: '' },
  });
});

test('turns action decorations off with false', () => {
  assert.equal(resolveActions(false), null);
});

test('uses the default chapter options without options', () => {
  assert.deepEqual(resolveChapters(undefined), DEFAULT_CHAPTERS);
});

test('overrides the chapter duration', () => {
  assert.deepEqual(resolveChapters({ duration: 3000 }), { duration: 3000 });
});

test('turns chapters off with false', () => {
  assert.equal(resolveChapters(false), null);
});

test('titles the chapter with the test and describes where it lives', () => {
  const testInfo = { title: 'looped 1', project: { name: 'chromium' }, titlePath: ['demo.spec.cjs', 'looped', 'looped 1'] };
  assert.deepEqual(chapterFor(testInfo), { title: 'looped 1', description: 'chromium › demo.spec.cjs › looped' });
});

test('leaves an unnamed project out of the chapter description', () => {
  const testInfo = { title: 'with page', project: { name: '' }, titlePath: ['demo.spec.cjs', 'with page'] };
  assert.equal(chapterFor(testInfo).description, 'demo.spec.cjs');
});
