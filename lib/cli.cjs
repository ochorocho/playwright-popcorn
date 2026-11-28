'use strict';
// playwright-popcorn [options] [playwright test arguments]

const path = require('node:path');
const { createViewer } = require('./viewer.cjs');

const HELP = `Usage: playwright-popcorn [options] [playwright test arguments]

Runs Playwright tests one at a time, slowly, and streams the browser to a
live viewer page. Pick the tests to run in the viewer's sidebar.

Options:
  --port=<port>              Viewer port (default 9325, 0 picks a free port)
  --host=<host>              Address to listen on (default 127.0.0.1; 0.0.0.0 in containers)
  --slow-mo=<ms>             Delay before each browser action (default 1000), sets PLAYWRIGHT_SLOWMO
  --test-delay=<ms>          Pause after each test (default 0), sets PLAYWRIGHT_TEST_DELAY
  --highlight-duration=<ms>  How long action highlights show (0 turns them off)
  --chapter-duration=<ms>    How long the chapter card shows (0 turns it off)
  --result-duration=<ms>     Minimum time the result card shows (0 turns it off)
  --stream-size=<W>x<H>      Maximum frame size (default: the page's viewport; can only scale down)
  --stream-quality=<0-100>   JPEG quality of the frames (default 70)
  --record=<dir>             Save a video of each test with a page to <dir>
  --once                     Run the tests once and exit with Playwright's exit code (CI, scripts)
  -h, --help                 Show this help
  --version                  Show the version

Everything else is passed to \`playwright test\`: files, file:line, -g, --project, -c, …
Without --once the viewer keeps running until Ctrl+C. Test arguments narrow the
viewer's list and start a first run right away.
`;

const NUMBER_OPTIONS = {
  '--port': 'port',
  '--slow-mo': 'slowMo',
  '--test-delay': 'testDelay',
  '--highlight-duration': 'highlightDuration',
  '--chapter-duration': 'chapterDuration',
  '--result-duration': 'resultDuration',
  '--stream-quality': 'streamQuality',
};

// Optional settings: only set when given, so the fixture's options and defaults apply otherwise.
const OPTIONAL_ENV = {
  highlightDuration: 'PLAYWRIGHT_HIGHLIGHT_DURATION',
  chapterDuration: 'PLAYWRIGHT_CHAPTER_DURATION',
  resultDuration: 'PLAYWRIGHT_RESULT_DURATION',
  streamSize: 'PLAYWRIGHT_STREAM_SIZE',
  streamQuality: 'PLAYWRIGHT_STREAM_QUALITY',
};

function playwrightEnv(env, options, cwd = process.cwd()) {
  const result = { ...env, PLAYWRIGHT_SLOWMO: String(options.slowMo), PLAYWRIGHT_TEST_DELAY: String(options.testDelay) };
  if (options.record) result.PLAYWRIGHT_RECORD_DIR = path.resolve(cwd, options.record);
  for (const [option, name] of Object.entries(OPTIONAL_ENV)) {
    if (options[option] !== undefined) result[name] = String(options[option]);
  }
  return result;
}

function parseArgs(argv) {
  const options = { port: 9325, host: '127.0.0.1', slowMo: 1000, testDelay: 0, once: false, help: false, version: false };
  const args = [];
  for (const arg of argv) {
    const [name, value] = arg.split(/=(.*)/s);
    if (name in NUMBER_OPTIONS) {
      if (!/^\d+$/.test(value ?? '')) {
        throw new Error(`${name} expects a non-negative integer, got '${value ?? ''}'.`);
      }
      options[NUMBER_OPTIONS[name]] = Number(value);
      if (name === '--stream-quality' && options.streamQuality > 100) {
        throw new Error(`--stream-quality expects a number from 0 to 100, got '${value}'.`);
      }
    } else if (name === '--stream-size') {
      const [, width, height] = /^(\d+)x(\d+)$/.exec(value ?? '') ?? [];
      if (!(width > 0 && height > 0)) throw new Error(`--stream-size expects <width>x<height>, e.g. 1280x720, got '${value ?? ''}'.`);
      options.streamSize = `${Number(width)}x${Number(height)}`;
    } else if (name === '--host' && value) {
      options.host = value;
    } else if (name === '--record') {
      if (!value) throw new Error('--record expects a directory, e.g. --record=videos.');
      options.record = value;
    } else if (arg === '--once') {
      options.once = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--version') {
      options.version = true;
    } else {
      args.push(arg);
    }
  }
  return { options, args };
}

/**
 * Runs the CLI. Resolves with the process exit code.
 * @param {string[]} argv
 * @param {{ out?: NodeJS.WritableStream, err?: NodeJS.WritableStream, signals?: NodeJS.EventEmitter, env?: object, cwd?: string }} [io]
 */
async function main(argv, { out = process.stdout, err = process.stderr, signals = process, env = process.env, cwd = process.cwd() } = {}) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (e) {
    err.write(`Error: ${e.message}\n`);
    return 1;
  }
  const { options, args } = parsed;
  if (options.help) {
    out.write(HELP);
    return 0;
  }
  if (options.version) {
    out.write(`${require('../package.json').version}\n`);
    return 0;
  }

  const viewer = createViewer({
    args,
    cwd,
    env: playwrightEnv(env, options, cwd),
    onOutput: (text) => out.write(text),
  });
  let port;
  try {
    port = await viewer.listen(options.port, options.host);
  } catch (e) {
    err.write(`Error: viewer could not listen on ${options.host}:${options.port} (${e.message}).\n`);
    return 1;
  }
  const shownHost = ['0.0.0.0', '::'].includes(options.host) ? 'localhost' : options.host;
  out.write(`Follow along at http://${shownHost}:${port}\n`);
  if (options.record) out.write(`Saving videos to ${path.resolve(cwd, options.record)}\n`);
  out.write('\n');

  if (options.once) {
    const code = await viewer.startRun();
    out.write(`Viewer received ${viewer.frames()} frames.\n`);
    await viewer.close();
    return typeof code === 'number' ? code : 1;
  }

  if (args.length > 0) viewer.startRun().catch((e) => err.write(`Error: ${e.message}\n`));
  out.write('Pick tests to run in the viewer. Press Ctrl+C to stop.\n');
  await new Promise((resolve) => {
    signals.once('SIGINT', resolve);
    signals.once('SIGTERM', resolve);
  });
  out.write('\nStopping…\n');
  await viewer.close();
  return 0;
}

module.exports = { parseArgs, playwrightEnv, main, HELP };
