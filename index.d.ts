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
export function withFollowAlong<T extends TestType<any, any>>(test: T): T;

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
