'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { testKey, testsFromReport, testListLine } = require('../lib/tests.cjs');

const report = {
  config: { rootDir: '/app/tests', projects: [{ name: 'setup' }, { name: 'en' }, { name: 'de' }] },
  errors: [{ message: 'SyntaxError in broken.spec.ts' }],
  suites: [{
    title: 'login.spec.ts',
    file: 'login.spec.ts',
    specs: [{ title: 'top level', file: 'login.spec.ts', line: 3, tags: ['@smoke'], tests: [{ projectName: 'en' }] }],
    suites: [{
      title: 'login',
      specs: [
        { title: 'as admin', file: 'login.spec.ts', line: 9, tests: [{ projectName: 'en' }, { projectName: 'de' }] },
        { title: 'as editor', file: 'login.spec.ts', line: 9, tests: [{ projectName: 'en' }] },
      ],
    }],
  }],
};

test('lists one entry per test and project', () => {
  const { tests } = testsFromReport(report);
  assert.deepEqual(tests.map((t) => `${t.project}: ${t.titles.join(' › ')}`), [
    'en: top level',
    'en: login › as admin',
    'de: login › as admin',
    'en: login › as editor',
  ]);
});

test('keys are unique, also for tests sharing a line', () => {
  const { tests } = testsFromReport(report);
  assert.equal(new Set(tests.map((t) => t.key)).size, tests.length);
  assert.equal(tests[1].key, testKey('en', '/app/tests/login.spec.ts', ['login', 'as admin']));
});

test('keeps tags, projects and listing errors', () => {
  const list = testsFromReport(report);
  assert.deepEqual(list.tests[0].tags, ['@smoke']);
  assert.deepEqual(list.projects, ['setup', 'en', 'de']);
  assert.deepEqual(list.errors, ['SyntaxError in broken.spec.ts']);
});

test('builds a --test-list line with project, file and titles', () => {
  const { tests } = testsFromReport(report);
  assert.equal(testListLine(tests[2]), '[de] › login.spec.ts › login › as admin');
});
