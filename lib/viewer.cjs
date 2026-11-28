'use strict';
// Viewer server. No dependencies: plain Node.
//
//   GET  /        viewer page (viewer.html)
//   GET  /stream  MJPEG stream of the latest frames
//   GET  /events  Server-Sent Events: current test, run state, test results, run output
//   GET  /status  JSON { frames, status, running, exitCode }
//   GET  /tests   JSON list of the tests (`playwright test --list`)
//   POST /run     JSON { tests?: [key], project? }: run tests (all without `tests`)
//   POST /stop    stop the current run
//   POST /frame   JPEG frame from the fixture
//   POST /event   JSON status update from the fixture

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { testsFromReport, testListLine } = require('./tests.cjs');

const BOUNDARY = 'followframe';
const OUTPUT_LIMIT = 256 * 1024;
const PAGE = fs.readFileSync(path.join(__dirname, 'viewer.html'));

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const body = (await readBody(req)).toString('utf8');
  return body.trim() === '' ? {} : JSON.parse(body);
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
}

function writeFrame(res, frame) {
  res.write(`--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`);
  res.write(frame);
  res.write('\r\n');
}

/**
 * @param {object} options
 * @param {string[]} [options.args]    `playwright test` arguments added to every list and run
 * @param {string}   [options.cwd]     Playwright working directory
 * @param {object}   [options.env]     environment for Playwright (slow-mo, test delay, …)
 * @param {(text: string) => void} [options.onOutput]  receives the output of each run
 */
function createViewer({ args = [], cwd = process.cwd(), env = process.env, onOutput = () => {} } = {}) {
  const testListFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'playwright-popcorn-')), 'test-list.txt');
  let port = null;
  let latestFrame = null;
  let frameCount = 0;
  let status = { title: 'Waiting for tests…' };
  let results = {};
  let run = null; // { child, done } while a run is active
  let exitCode = null;
  let tests = new Map(); // key -> test, from the last listing
  let output = ''; // output of the current run
  const streamClients = new Set();
  const eventClients = new Set();

  function broadcast(event, data) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of eventClients) res.write(msg);
  }

  const runState = () => ({ running: run !== null, exitCode });

  function emitOutput(chunk) {
    const text = String(chunk);
    onOutput(text);
    output = (output + text).slice(-OUTPUT_LIMIT);
    broadcast('output', text);
  }

  // Playwright from the project, with the viewer's port for the fixture
  function playwright(playwrightArgs, extraEnv, stdio) {
    return spawn('npx', ['playwright', ...playwrightArgs], {
      cwd,
      env: { ...env, PLAYWRIGHT_FOLLOW_PORT: String(port), ...extraEnv },
      stdio,
      // Own process group, so stop() reaches Playwright and its workers
      detached: true,
    });
  }

  function listTests() {
    return new Promise((resolve) => {
      const child = playwright(['test', '--list', '--reporter=json', ...args], {}, ['ignore', 'pipe', 'pipe']);
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => { stdout += c; });
      child.stderr.on('data', (c) => { stderr += c; });
      child.on('close', (code) => {
        let list;
        try {
          // Config files may log to stdout before the report
          list = testsFromReport(JSON.parse(stdout.slice(stdout.indexOf('{'))));
        } catch (e) {
          resolve({ tests: [], projects: [], errors: [`playwright test --list failed (exit ${code}): ${stderr || stdout || e.message}`], args });
          return;
        }
        tests = new Map(list.tests.map((t) => [t.key, t]));
        resolve({ ...list, args });
      });
    });
  }

  // Validates a run request and returns its `playwright` arguments
  async function prepareRun({ tests: keys, project } = {}) {
    const runArgs = ['test', '--workers=1', '--timeout=0', ...args];
    if (project) runArgs.push(`--project=${project}`);
    if (Array.isArray(keys)) {
      if (tests.size === 0) await listTests();
      const unknown = keys.filter((k) => !tests.has(k));
      if (keys.length === 0) throw new Error('No tests selected.');
      if (unknown.length > 0) throw new Error(`Unknown tests: ${unknown.join(', ')}`);
      fs.writeFileSync(testListFile, keys.map((k) => testListLine(tests.get(k))).join('\n') + '\n');
      runArgs.push(`--test-list=${testListFile}`);
    }
    return runArgs;
  }

  // Starts Playwright; returns a promise for its exit code
  function launch(runArgs) {
    if (run) throw new Error('A run is already in progress.');
    output = '';
    broadcast('output-all', output);
    emitOutput(`$ npx playwright ${runArgs.join(' ')}\n`);
    const child = playwright(runArgs, { PLAYWRIGHT_FOLLOW: '1' }, ['ignore', 'pipe', 'pipe']);
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8'); // never split a multi-byte character
      stream.on('data', emitOutput);
    }
    const done = new Promise((resolve) => {
      child.on('close', (code, signal) => {
        run = null;
        exitCode = code === null ? signal : code;
        emitOutput(`Run finished (exit ${exitCode}).\n\n`);
        broadcast('run', runState());
        resolve(exitCode);
      });
    });
    run = { child, done };
    exitCode = null;
    results = {};
    broadcast('run', runState());
    return done;
  }

  /** Runs the given test keys (all tests without keys); resolves with the exit code. */
  async function startRun(request) {
    if (run) throw new Error('A run is already in progress.');
    return launch(await prepareRun(request));
  }

  /** Stops the current run: SIGINT lets Playwright clean up, SIGKILL after 5s. */
  function stopRun() {
    if (!run) return Promise.resolve(exitCode);
    const { child, done } = run;
    process.kill(-child.pid, 'SIGINT');
    const timer = setTimeout(() => process.kill(-child.pid, 'SIGKILL'), 5000);
    return done.finally(() => clearTimeout(timer));
  }

  const server = http.createServer(async (req, res) => {
    const url = req.url.split('?')[0];

    if (req.method === 'POST' && url === '/frame') {
      latestFrame = await readBody(req);
      frameCount++;
      for (const client of streamClients) writeFrame(client, latestFrame);
      res.writeHead(204).end();
      return;
    }

    if (req.method === 'POST' && url === '/event') {
      try {
        status = await readJson(req);
      } catch (e) {
        res.writeHead(400).end(`Invalid JSON: ${e.message}`);
        return;
      }
      broadcast('status', status);
      if (status.key) {
        results[status.key] = status.state;
        broadcast('result', { key: status.key, state: status.state });
      }
      res.writeHead(204).end();
      return;
    }

    if (req.method === 'POST' && url === '/run') {
      if (run) {
        json(res, 409, { error: 'A run is already in progress.' });
        return;
      }
      try {
        // The end of the run is reported via /events and /status
        launch(await prepareRun(await readJson(req)));
      } catch (e) {
        json(res, 400, { error: e.message });
        return;
      }
      json(res, 202, runState());
      return;
    }

    if (req.method === 'POST' && url === '/stop') {
      if (!run) {
        json(res, 409, { error: 'No run in progress.' });
        return;
      }
      stopRun();
      json(res, 202, runState());
      return;
    }

    if (req.method !== 'GET') {
      res.writeHead(405).end();
      return;
    }

    switch (url) {
      case '/':
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
        return;
      case '/status':
        json(res, 200, { frames: frameCount, status, ...runState() });
        return;
      case '/tests':
        json(res, 200, await listTests());
        return;
      case '/stream':
        res.writeHead(200, {
          'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}`,
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        streamClients.add(res);
        if (latestFrame) writeFrame(res, latestFrame);
        req.on('close', () => streamClients.delete(res));
        return;
      case '/events':
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        eventClients.add(res);
        res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);
        res.write(`event: run\ndata: ${JSON.stringify(runState())}\n\n`);
        res.write(`event: results\ndata: ${JSON.stringify(results)}\n\n`);
        res.write(`event: output-all\ndata: ${JSON.stringify(output)}\n\n`);
        req.on('close', () => eventClients.delete(res));
        return;
      default:
        res.writeHead(404).end();
    }
  });

  return {
    /** Starts listening; port 0 picks a free port. Resolves with the port. */
    listen(listenPort = 9325, host = '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(listenPort, host, () => {
          port = server.address().port;
          resolve(port);
        });
      });
    },
    startRun,
    stopRun,
    listTests,
    frames: () => frameCount,
    /** Stops a run, closes all connections and the server. */
    async close() {
      await stopRun();
      for (const res of [...streamClients, ...eventClients]) res.end();
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(path.dirname(testListFile), { recursive: true, force: true });
    },
  };
}

module.exports = { createViewer };
