## Stage 1: Full-size stream
**Goal**: Frames at the page's viewport size instead of Playwright's 800×800 cap.
**Success Criteria**: `screencast.start()` gets `size: page.viewportSize()`; pages without a fixed viewport keep Playwright's default.
**Tests**: unit test for the start options; integration tests still pass.
**Status**: Complete

## Stage 2: Result card
**Goal**: Green/red/grey card with the outcome (and the error on failure) at the end of each test with a page, shown during the test delay.
**Success Criteria**: card shows for max(test delay, `results.duration` = 1000); the test delay is not slept twice; `results: false` turns it off; a closed page is skipped.
**Tests**: unit tests for the card HTML (status, escaped and ANSI-free error) and options.
**Status**: Not Started

## Stage 3: CLI settings
**Goal**: `--highlight-duration`, `--chapter-duration`, `--result-duration` (0 turns one off) passed as env vars, overriding code options.
**Success Criteria**: env vars only set when the flag is given; fixture applies them over `withFollowAlong()` options.
**Tests**: parseArgs tests; unit tests for the env override.
**Status**: Not Started

## Stage 4: Recording
**Goal**: `--record=<dir>` saves a `.webm` per test with a page.
**Success Criteria**: one file per test (and retry), named after project, file and title; works with `--once`.
**Tests**: file name unit test; CLI integration test that a video is written.
**Status**: Not Started
