import { test, expect } from '@playwright/test';

test('formats, minifies, changes indentation, validates and clears', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#status')).toHaveClass(/valid/);
  await page.locator('#input').fill('{"hello":"world","items":[1,true,null]}');
  await page.locator('#format').click();
  await expect(page.locator('#output')).toContainText('"hello": "world"');
  await expect(page.locator('#keys')).toHaveText('2');
  await expect(page.locator('#arrays')).toHaveText('1');
  await page.locator('#indent').selectOption('4');
  await expect(page.locator('#output')).toContainText('\n    "hello"');
  await page.locator('#minify').click();
  await expect(page.locator('#output')).toHaveText('{"hello":"world","items":[1,true,null]}');
  await page.locator('#input').fill('{\n  "hello": 1,\n}');
  await expect(page.locator('#status')).toHaveClass(/invalid/);
  await expect(page.locator('#download')).toBeDisabled();
  await page.locator('#locate-error').click();
  await expect(page.locator('#input')).toBeFocused();
  await page.locator('#clear').click();
  await expect(page.locator('#input')).toHaveValue('');
  await expect(page.locator('#status')).toHaveClass(/ready/);
  await expect(page.locator('#input-count')).toHaveText('0 characters');
  expect(errors).toEqual([]);
});

test('uploads, downloads, copies output and remembers theme', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.locator('#upload-file').setInputFiles({ name: 'example.json', mimeType: 'application/json', buffer: Buffer.from('\uFEFF{"unicode":"مرحبا 🌍"}') });
  await expect(page.locator('#output')).toContainText('مرحبا 🌍');
  await page.locator('#copy-output').click();
  await expect(page.locator('#toast')).toHaveText('Copied to clipboard.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(copied)).toEqual({ unicode: 'مرحبا 🌍' });
  const downloaded = page.waitForEvent('download');
  await page.locator('#download').click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('formatted.json');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const downloadedText = Buffer.concat(chunks).toString('utf8');
  expect(downloadedText).toBe(await page.locator('#output').textContent());
  // Windows clipboard text normalizes LF to CRLF; downloaded bytes retain LF.
  expect(downloadedText).toBe(copied.replace(/\r\n/g, '\n'));
  await page.locator('#theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('tree lazily expands and paginates; malicious strings stay text', async ({ page }) => {
  await page.goto('/');
  const value = { items: Array.from({ length: 205 }, (_, id) => id), html: '<img src=x onerror="window.hacked=true">' };
  await page.locator('#input').fill(JSON.stringify(value));
  await page.locator('#format').click();
  await expect(page.locator('#status')).toHaveClass(/valid/);
  await expect(page.locator('#tree').getByText('items', { exact: true })).toBeVisible();
  await page.locator('#tree summary').filter({ hasText: 'items' }).click();
  await expect(page.locator('.tree-more')).toHaveText('Show next 100 (105 remaining)');
  await page.locator('.tree-more').click();
  await expect(page.locator('.tree-more')).toHaveText('Show next 5 (5 remaining)');
  await page.locator('.tree-more').click();
  await expect(page.locator('.tree-more')).toHaveCount(0);
  await expect(page.locator('#tree img')).toHaveCount(0);
  await page.locator('#collapse').click();
  await expect(page.locator('#tree > details')).not.toHaveAttribute('open');
});

test('mobile layout fits and keyboard shortcut formats', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#input').fill('{"mobile":true}');
  await page.locator('#input').press('Control+Enter');
  await expect(page.locator('#output')).toContainText('"mobile": true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('handles scalar roots, rapid edits, precision warnings and workspace reset', async ({ page }) => {
  await page.goto('/');
  await page.locator('#input').fill('null');
  await expect(page.locator('#root-type')).toHaveText('null');
  await expect(page.locator('#depth')).toHaveText('0');
  await page.locator('#input').fill('{"a":9007199254740993,"a":2}');
  await page.locator('#format').click();
  await expect(page.locator('#warnings')).toContainText('Duplicate object keys');
  await expect(page.locator('#output')).toContainText('9007199254740993');
  await page.locator('#input').fill(JSON.stringify(Array.from({ length: 10000 }, (_, id) => ({ id }))));
  await page.locator('#format').click();
  await page.locator('#input').fill('{"latest":true}');
  await expect(page.locator('#root-type')).toHaveText('object');
  await expect(page.locator('#keys')).toHaveText('1');
  await expect(page.locator('#output')).toHaveText('');
  await page.locator('#indent').selectOption('4');
  await expect(page.locator('#output')).toContainText('"latest": true');
  await page.locator('#reset').click();
  await expect(page.locator('#indent')).toHaveValue('2');
  await expect(page.locator('#input')).toHaveValue('');
  await expect(page.locator('#keys')).toHaveText('—');
});

test('rejects oversized uploads without replacing current input', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#status')).toHaveClass(/valid/);
  const previous = await page.locator('#input').inputValue();
  await page.locator('#upload-file').setInputFiles({ name: 'large.json', mimeType: 'application/json', buffer: Buffer.alloc(2_000_001, ' ') });
  await expect(page.locator('#toast')).toContainText('at most 2 MB');
  await expect(page.locator('#input')).toHaveValue(previous);
});

test('captures desktop and mobile themes without layout overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto('/');
  await expect(page.locator('#status')).toHaveClass(/valid/);
  await expect(page.locator('#tree').getByText('project', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'screenshots/desktop-dark.png', fullPage: true, animations: 'disabled' });
  await page.locator('#theme').click();
  await page.screenshot({ path: 'screenshots/desktop-light.png', fullPage: true, animations: 'disabled' });
  await page.locator('#theme').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'screenshots/mobile-dark.png', fullPage: true, animations: 'disabled' });
});
