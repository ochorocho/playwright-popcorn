'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveActions, DEFAULT_ACTIONS } = require('../lib/fixture.cjs');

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
