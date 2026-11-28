import type { TestType } from '@playwright/test';

/**
 * Wraps the project's `test` so `playwright-popcorn` can stream its page and
 * report its results. Does nothing outside `playwright-popcorn`.
 *
 * @example
 * import { test as base } from '@playwright/test';
 * import { withFollowAlong } from '@ochorocho/playwright-popcorn';
 * export const test = withFollowAlong(base);
 */
export function withFollowAlong<T extends TestType<any, any>>(test: T, options?: FollowAlongOptions): T;

export interface FollowAlongOptions {
  /**
   * Action decorations in the live view, passed to `page.screencast.showActions()`.
   * Overrides the defaults (`style` key by key); `false` turns them off.
   */
  actions?: false | ActionOptions;
  /**
   * Title card with the test's title at the start of each test that uses `page`.
   * `false` turns it off.
   */
  chapters?: false | ChapterOptions;
  /**
   * Card with the outcome (and the error of a failed test) at the end of each
   * test that uses `page`. `false` turns it off.
   */
  results?: false | ResultOptions;
}

export interface ResultOptions {
  /** Minimum time the card shows, in ms (default: 1000). A longer test delay keeps it up longer. */
  duration?: number;
}

export interface ChapterOptions {
  /** How long the card shows, in ms (default: 1500). The test waits for it. */
  duration?: number;
}

export interface ActionOptions {
  /** Position of the action title (default: 'top-right'). */
  position?: 'top-left' | 'top' | 'top-right' | 'bottom-left' | 'bottom' | 'bottom-right';
  /** How long each decoration shows, in ms (default: 500). Playwright waits this long before each action. */
  duration?: number;
  /** Animated mouse pointer (default: 'pointer'). Playwright >= 1.61. */
  cursor?: 'none' | 'pointer';
  /** CSS declarations per decoration; an empty string turns one off. Playwright >= 1.64. */
  style?: {
    /** Box over the target element (default: pink outline). */
    highlight?: string;
    /** Marker centred on the action point (default: pink dot). */
    point?: string;
    /** Action title. */
    title?: string;
  };
}

export interface RunRequest {
  /** Test keys from `listTests()`; all tests when omitted. */
  tests?: string[];
  /** Adds `--project=<project>`. */
  project?: string;
}

export interface ViewerTest {
  key: string;
  project: string;
  file: string;
  line: number;
  titles: string[];
  tags: string[];
}

export interface Viewer {
  /** Starts listening; port 0 picks a free port. Resolves with the port. */
  listen(port?: number, host?: string): Promise<number>;
  /** Runs tests one at a time; resolves with Playwright's exit code (or the signal name). */
  startRun(request?: RunRequest): Promise<number | string>;
  /** Stops the current run. */
  stopRun(): Promise<number | string | null>;
  listTests(): Promise<{ tests: ViewerTest[]; projects: string[]; errors: string[]; args: string[] }>;
  /** Number of frames received so far. */
  frames(): number;
  /** Stops a run and closes the server. */
  close(): Promise<void>;
}

export function createViewer(options?: {
  /** `playwright test` arguments added to every list and run. */
  args?: string[];
  /** Playwright working directory (default: process.cwd()). */
  cwd?: string;
  /** Environment for Playwright, e.g. PLAYWRIGHT_SLOWMO (default: process.env). */
  env?: Record<string, string | undefined>;
  /** Receives the output of each run. */
  onOutput?: (text: string) => void;
}): Viewer;
