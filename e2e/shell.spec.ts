import { expect, test, type Page } from '@playwright/test';

const consoleErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.getByTestId('code-editor').locator('.cm-content')).toBeVisible();
});

test.afterEach(({ page }) => {
  // Catches CSP violations and React errors that don't break the UI visibly.
  expect(consoleErrors.get(page)).toEqual([]);
});

test('renders the shell with production security headers', async ({ page, request }) => {
  await expect(page).toHaveTitle('Dryrun');
  await expect(page.getByRole('tab')).toHaveText(['Approach', 'Complexity', 'Debug', 'Animate']);
  await expect(page.getByRole('radio', { name: 'C++' })).toHaveAttribute('aria-checked', 'true');

  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
  const response = await request.get('/');
  expect(response.headers()['content-security-policy']).toContain("connect-src 'self'");
});

test('command palette filters and runs a command', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+K');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await page.keyboard.type('python');
  await expect(palette.getByRole('option').first()).toHaveText(/Switch to Python/);
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Python' })).toHaveAttribute('aria-checked', 'true');
});

test('unshipped commands say which milestone brings them', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+K');
  await page.keyboard.type('stress');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Start stress test arrives in M5.');
});

test('⌘↵ in the editor runs instead of inserting a line', async ({ page }) => {
  const editor = page.getByTestId('code-editor').locator('.cm-content');
  await editor.click();
  await page.keyboard.type('int x = 1;');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByRole('status')).toHaveText('Run examples arrives in M2.');
  await expect(editor.locator('.cm-line')).toHaveCount(1);
});

test('each language keeps its own draft', async ({ page }) => {
  const editor = page.getByTestId('code-editor').locator('.cm-content');
  await editor.click();
  await page.keyboard.type('// cpp draft');
  await page.getByRole('radio', { name: 'Python' }).click();
  await expect(editor).not.toContainText('cpp draft');
  await page.getByRole('radio', { name: 'C++' }).click();
  await expect(editor).toContainText('// cpp draft');
});

test('shortcuts overlay opens with ? and closes with Escape', async ({ page }) => {
  await page.locator('body').press('?');
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('tabs follow the ARIA keyboard pattern', async ({ page }) => {
  await page.getByRole('tab', { name: 'Approach' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Complexity' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Animate' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('panel-animate')).toContainText('Coming in M3');
});

test('panels resize from the keyboard', async ({ page }) => {
  const splitter = page.getByRole('separator', { name: 'Resize panels' });
  await expect(splitter).toHaveAttribute('aria-valuenow', '50');
  await splitter.focus();
  await page.keyboard.press('ArrowRight');
  await expect(splitter).toHaveAttribute('aria-valuenow', '52');
});
