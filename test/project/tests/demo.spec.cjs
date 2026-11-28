const base = require('@playwright/test');
const { withFollowAlong } = require('../../../index.cjs');

const test = withFollowAlong(base.test);
const { expect } = base;

test('with page', async ({ page }) => {
  await page.setContent('<button onclick="this.textContent = \'done\'">go</button>');
  await page.getByRole('button').click();
  await expect(page.getByRole('button')).toHaveText('done');
});

test('without page', async () => {
  expect(process.env.PLAYWRIGHT_FOLLOW).toBe('1');
});

// Both tests share one line, so only --test-list can address them one by one.
// POPCORN_FAIL=<n> makes test n fail.
test.describe('looped', () => {
  for (const n of [1, 2]) {
    test(`looped ${n}`, async () => {
      expect(process.env.POPCORN_FAIL).not.toBe(String(n));
    });
  }
});
