'use strict';
// The test list shown in the viewer, built from `playwright test --list --reporter=json`.

const path = require('node:path');

// Identifies one test in one project. follow-fixture.cjs builds the same key from testInfo.
function testKey(project, absFile, titles) {
  return `${project}|${absFile}|${titles.join(' › ')}`;
}

function collect(suite, rootDir, titles, out) {
  for (const spec of suite.specs || []) {
    const t = [...titles, spec.title];
    // One entry per project, so a single entry runs exactly one test
    for (const project of new Set(spec.tests.map((x) => x.projectName))) {
      out.push({
        key: testKey(project, path.join(rootDir, spec.file), t),
        project,
        file: spec.file,
        line: spec.line,
        titles: t,
        tags: spec.tags || [],
      });
    }
  }
  for (const child of suite.suites || []) collect(child, rootDir, [...titles, child.title], out);
}

function testsFromReport(report) {
  const tests = [];
  for (const fileSuite of report.suites || []) collect(fileSuite, report.config.rootDir, [], tests);
  return {
    tests,
    projects: (report.config.projects || []).map((p) => p.name),
    errors: (report.errors || []).map((e) => e.message || String(e)),
  };
}

// A line for `playwright test --test-list`. Unlike file:line it also tells apart
// tests created in a loop, which share their line.
function testListLine(test) {
  return [`[${test.project}]`, test.file, ...test.titles].join(' › ');
}

module.exports = { testKey, testsFromReport, testListLine };
