// Drive the spike page in headless Chromium and print the worker's report.
import * as pw from '@playwright/test';
const engine = process.env.ENGINE ?? 'chromium';
const browser = await pw[engine].launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`http://localhost:${process.env.PORT ?? 4400}/browser/index.html`);
await page.waitForFunction(() => window.spikeResult !== null, null, {
  timeout: 600_000,
  polling: 1000,
});
const result = await page.evaluate(() => window.spikeResult);
console.log(await page.locator('#log').textContent());
console.log(
  JSON.stringify(
    {
      crossOriginIsolated: await page.evaluate(() => crossOriginIsolated),
      consoleErrors: errors,
      ...result,
    },
    null,
    1,
  ),
);
await browser.close();
