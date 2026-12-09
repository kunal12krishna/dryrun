import * as pw from '@playwright/test';
const browser = await pw[process.env.ENGINE ?? 'chromium'].launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => errors.push(`${m.type()}: ${m.text()}`.slice(0, 200)));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
await page.goto('http://localhost:4401/spikes/python-runtime/index.html');
try {
  await page.waitForFunction(() => window.result, null, { timeout: Number(process.env.TIMEOUT ?? 240_000), polling: 500 });
} catch {
  console.log('TIMEOUT. Log so far:\n' + (await page.locator('#log').textContent()) + '\n' + errors.join('\n'));
  await browser.close();
  process.exit(1);
}
console.log(JSON.stringify({ ...(await page.evaluate(() => window.result)), consoleErrors: errors.slice(0, 3) }, null, 1));
await browser.close();
