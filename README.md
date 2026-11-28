# playwright-popcorn

Watch your Playwright tests like a movie. `playwright-popcorn` runs tests one at a time, slowed down, and streams the browser to a live viewer page. Pick the tests to run in the viewer's sidebar, follow each action as it happens and read the run's output next to it.

Useful for demos, onboarding walkthroughs, and watching a failing flow without opening a trace.

- Live browser view with action highlights (`page.screencast`)
- Sidebar with all tests: run one, the selected ones, the filtered ones, or all
- Result of each test's last run, and the full run output
- No dependencies besides your own `@playwright/test`

## Requirements

- Node.js 20 or newer
- `@playwright/test` 1.59 or newer (the live view uses `page.screencast`)

## Setup

1. Install the package:

   ```bash
   npm install -D @ochorocho/playwright-popcorn
   ```

2. Let the slow-down reach the browser. In `playwright.config.ts`:

   ```ts
   use: {
     launchOptions: { slowMo: Number(process.env.PLAYWRIGHT_SLOWMO ?? 0) },
   },
   ```

3. Wrap your `test`, in each spec or once in your shared fixtures file:

   ```ts
   import { test as base, expect } from '@playwright/test';
   import { withFollowAlong } from '@ochorocho/playwright-popcorn';

   export const test = withFollowAlong(base);
   ```

   If you already extend `test`, wrap the base first: `withFollowAlong(base).extend({ … })`.

### Action highlights

The live view marks each action: a title with the action, an outline over the target element, a dot where it clicks and an animated mouse pointer. Change them with the `actions` option of `withFollowAlong()`:

```ts
export const test = withFollowAlong(base, {
  actions: {
    duration: 800,                 // ms each highlight shows
    position: 'bottom',            // where the title shows
    style: { point: '' },          // '' turns one decoration off
  },
});
```

| Option | Default | Description |
|--------|---------|-------------|
| `position` | `'top-right'` | Where the action title shows: `top-left`, `top`, `top-right`, `bottom-left`, `bottom`, `bottom-right` |
| `duration` | `500` | How long each highlight shows, in ms. Playwright waits this long before each action, on top of `--slow-mo`. |
| `cursor` | `'pointer'` | `'none'` hides the animated mouse pointer. Playwright 1.61+. |
| `style.highlight` | pink outline | CSS for the box over the target element. Playwright 1.64+. |
| `style.point` | pink dot | CSS for the marker centred on the action point. Playwright 1.64+. |
| `style.title` | Playwright's | CSS for the action title. |

`style` is merged key by key with the defaults. `actions: false` turns all highlights off. Older Playwright versions ignore the options they don't support.

### Chapters

Each test that uses `page` starts with a title card: the test's title, with the project, file and `describe` blocks below it. The test waits while the card shows.

```ts
export const test = withFollowAlong(base, { chapters: { duration: 3000 } });
```

| Option | Default | Description |
|--------|---------|-------------|
| `duration` | `1500` | How long the card shows, in ms (plus a short fade) |

`chapters: false` turns the cards off.

### Result cards

Each test that uses `page` ends with a card showing its outcome: passed, failed, timed out or skipped, and the first lines of the error when it failed. The card stays up during `--test-delay`, and at least `duration`.

```ts
export const test = withFollowAlong(base, { results: { duration: 2000 } });
```

| Option | Default | Description |
|--------|---------|-------------|
| `duration` | `1000` | Minimum time the card shows, in ms. A longer `--test-delay` keeps it up longer. |

`results: false` turns the cards off.

### Full example

Every option in one place. All values except `style.title` are the defaults, so drop whatever you don't change.

`playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: {
    // Set by --slow-mo; 0 in normal runs.
    launchOptions: { slowMo: Number(process.env.PLAYWRIGHT_SLOWMO ?? 0) },
    // Also the resolution of the live view and recordings (Playwright's default).
    viewport: { width: 1280, height: 720 },
  },
});
```

`tests/fixtures.ts`:

```ts
import { test as base } from '@playwright/test';
import { withFollowAlong } from '@ochorocho/playwright-popcorn';

export { expect } from '@playwright/test';

export const test = withFollowAlong(base, {
  // Action highlights; `false` turns them off.
  actions: {
    position: 'top-right',  // title: top-left, top, top-right, bottom-left, bottom, bottom-right
    duration: 500,          // ms; Playwright waits this long before each action
    cursor: 'pointer',      // 'none' hides the animated pointer
    style: {
      highlight: 'outline: 3px solid #ff2e88; outline-offset: 2px; border-radius: 4px; background: rgb(255 46 136 / 12%)',
      point: 'width: 24px; height: 24px; box-sizing: border-box; border-radius: 50%; border: 3px solid #ff2e88; background: rgb(255 46 136 / 35%)',
      title: 'font-size: 18px',  // not a default: Playwright's own style otherwise
    },
  },
  // Title card at the start of each test; `false` turns it off.
  chapters: { duration: 1500 },
  // Outcome card at the end of each test; `false` turns it off.
  results: { duration: 1000 },
});
```

`tests/example.spec.ts`:

```ts
import { test, expect } from './fixtures';

test('has a title', async ({ page }) => {
  await page.goto('https://playwright.dev/');
  await expect(page).toHaveTitle(/Playwright/);
});
```

`package.json`, with every CLI option:

```json
{
  "scripts": {
    "popcorn": "playwright-popcorn --port=9325 --host=127.0.0.1 --slow-mo=1000 --test-delay=2000 --highlight-duration=800 --chapter-duration=2000 --result-duration=1500 --stream-size=1280x720 --stream-quality=70 --record=videos"
  }
}
```

`npm run popcorn` opens the viewer; `npm run popcorn -- --once -g @demo` runs the `@demo` tests once and exits. The `--*-duration` flags override the fixture's values for that run.

The fixture does nothing outside `playwright-popcorn`, so normal test runs are unaffected. Tests that don't use the wrapped `test` still run, slowed down, but have no live view and no result in the sidebar. Their output still shows in the viewer.

## Usage

```bash
npx playwright-popcorn [options] [playwright test arguments]
```

Open the printed URL (default `http://127.0.0.1:9325`) and pick tests in the sidebar. Press **Ctrl+C** to stop.

| Example | What it does |
|---------|--------------|
| `npx playwright-popcorn` | Opens the viewer with all tests; nothing runs until you pick tests |
| `npx playwright-popcorn -g @demo` | Lists only `@demo` tests and runs them right away |
| `npx playwright-popcorn tests/checkout.spec.ts:12` | A single test |
| `npx playwright-popcorn -c playwright.demo.config.ts` | Another config file |
| `npx playwright-popcorn --slow-mo=500 --test-delay=3000` | 0.5s per action, 3s pause after each test |
| `npx playwright-popcorn --once -g @demo` | Run once and exit with Playwright's exit code (CI, scripts) |

### Options

| Option | Default | Description |
|--------|---------|-------------|
| `--port=<port>` | `9325` | Viewer port. `0` picks a free one. |
| `--host=<host>` | `127.0.0.1` | Address to listen on. Use `0.0.0.0` inside containers. |
| `--slow-mo=<ms>` | `1000` | Delay before each browser action, passed as `PLAYWRIGHT_SLOWMO`. Needs setup step 2. |
| `--test-delay=<ms>` | `0` | Pause after each test, so viewers can look at the end state. Needs the fixture. |
| `--highlight-duration=<ms>` | fixture's | How long [action highlights](#action-highlights) show. `0` turns them off. Overrides `actions.duration` for this run. |
| `--chapter-duration=<ms>` | fixture's | How long the [chapter card](#chapters) shows. `0` turns it off. Overrides `chapters.duration`. |
| `--result-duration=<ms>` | fixture's | Minimum time the [result card](#result-cards) shows. `0` turns it off. Overrides `results.duration`. |
| `--stream-size=<W>x<H>` | viewport | Maximum frame size, e.g. `960x540` for a slow remote connection. Frames never get larger than the page's viewport, so set `use.viewport` in your Playwright config for sharper frames. Also applies to `--record`. |
| `--stream-quality=<0-100>` | `70` | JPEG quality of the frames. Lower saves bandwidth. |
| `--record=<dir>` | off | Save a `.webm` video of each test that uses `page` to `<dir>` (created if missing), named after project, file and title. The video shows the highlights and cards too. |
| `--once` | off | Run the given tests once, print the number of frames the viewer received, exit with Playwright's exit code. |
| anything else | – | Passed to `playwright test`: files, `file:line`, `-g`, `--grep-invert`, `--project`, `-c`, … |

Every run uses `--workers=1` (one test at a time) and `--timeout=0`, because slowed-down tests would otherwise hit the test timeout. `expect` timeouts are not changed.

### The viewer

| Action | How |
|--------|-----|
| Run a single test | Hover over it and click **▶** |
| Run the selected tests | Tick tests (or a whole file) and click **Run selected** |
| Run the filtered tests | Type in the filter box (title, file, project or `@tag`; all words must match), click **Run filtered** or press Enter |
| Run everything | **Run all** (with a project chosen: all tests of that project) |
| Stop a run | **Stop** |
| Pick up new or renamed tests | **↻** |
| Read the output | **Output** below the live view |
| Fullscreen (title bar and live view) | **⛶** in the header, press **F** or double-click the live view; **Esc** exits |

Each row is one test in one project and shows the result of its last run. Selections run with `--test-list`, so tests created in a loop that share a line are still run one by one. Project dependencies (such as a `setup` project) run as usual.

## Notes

- The action highlights are drawn into the page. Screenshots or visual comparisons taken during a run can include them, so don't record reference images with `playwright-popcorn`.
- The viewer has no authentication. Keep the default `127.0.0.1` unless it runs in a container.
- With DDEV, use the [ddev-playwright](https://github.com/ochorocho/ddev-playwright) add-on: `ddev playwright follow` runs `playwright-popcorn` in the Playwright container and opens the viewer.

## API

```js
const { createViewer } = require('@ochorocho/playwright-popcorn');

const viewer = createViewer({ args: ['-g', '@demo'], cwd: 'e2e' });
await viewer.listen(9325);
const exitCode = await viewer.startRun();
await viewer.close();
```

See `index.d.ts` for all options.

## Development

```bash
npm install
npx playwright install chromium
npm test
```

To release, push a version tag. CI publishes the package with the tag's version (`v0.2.0` publishes `0.2.0`) once the tests pass; the version in `package.json` is not used:

```bash
git tag v0.2.0 && git push origin v0.2.0
```

## License

Apache-2.0
