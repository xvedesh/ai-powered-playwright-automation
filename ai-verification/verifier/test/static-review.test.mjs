import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { reviewSource } from '../static-review.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HEADER = "import { test, expect } from '@fixtures/local-shop';\n";
const wrap = (/** @type {string} */ body) => `${HEADER}test('t', async ({ page, checkoutPage, cartPage }) => {\n${body}\n});\n`;
const rules = (/** @type {string} */ source) => reviewSource(source, { fileName: 'x.spec.ts' }).safety.violations.map((violation) => violation.rule);

test('a candidate asserting total == sum(price x quantity) passes both static gates', () => {
  const review = reviewSource(
    wrap(`const lines = await cartPage.getLines();
const expectedTotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
expect(await checkoutPage.getTotalAmount()).toBe(expectedTotal);`),
    { fileName: 'ok.spec.ts' }
  );
  assert.equal(review.safety.passed, true);
  assert.equal(review.quality.passed, true);
  assert.deepEqual(review.invariantAssertions.map((assertion) => assertion.line), [5]);
});

test('an assertion that only checks visibility is not an invariant assertion', () => {
  const review = reviewSource(wrap('await expect(checkoutPage.totalAmountRow).toBeVisible();'), { fileName: 'weak.spec.ts' });
  assert.equal(review.safety.passed, true);
  assert.deepEqual(review.quality.findings.map((finding) => finding.rule), ['no-invariant-assertion']);
});

test('a negated invariant assertion does not count', () => {
  const review = reviewSource(wrap('const expectedTotal = 2 * 500; const unitPrice = 500; const quantity = 2;\nexpect(await checkoutPage.getTotalAmount()).not.toBe(unitPrice * quantity);'), {
    fileName: 'neg.spec.ts'
  });
  assert.equal(review.invariantAssertions.length, 0);
});

test('a file without expect() is flagged', () => {
  const review = reviewSource(wrap('await page.goto("/checkout");'), { fileName: 'none.spec.ts' });
  assert.deepEqual(review.quality.findings.map((finding) => finding.rule), ['no-assertions']);
});

test('tautologies are flagged', () => {
  const review = reviewSource(wrap('const total = 1;\nexpect(total).toBe(total);\nexpect(3).toBe(3);'), { fileName: 'taut.spec.ts' });
  assert.equal(review.quality.findings.filter((finding) => finding.rule === 'tautological-assertion').length, 2);
});

test('stubbing, sleeps, page scripts and new contexts are safety violations', () => {
  assert.ok(rules(wrap("await page.route('**/checkout', (route) => route.fulfill({ body: '' }));")).includes('forbidden-member:route'));
  assert.ok(rules(wrap("await page.route('**/checkout', (route) => route.fulfill({ body: '' }));")).includes('forbidden-member:fulfill'));
  assert.ok(rules(wrap('await page.waitForTimeout(1000);')).includes('forbidden-member:waitForTimeout'));
  assert.ok(rules(wrap('await page.evaluate(() => 1);')).includes('forbidden-member:evaluate'));
  assert.ok(rules(wrap('await page.waitForFunction(() => true);')).includes('forbidden-member:waitForFunction'));
  assert.ok(rules(wrap("await page.addScriptTag({ content: '1' });")).includes('forbidden-member:addScriptTag'));
  assert.ok(rules(wrap("await page.setContent('<p>Rs. 1</p>');")).includes('forbidden-member:setContent'));
  assert.ok(rules(wrap('await page.context().newPage();')).includes('forbidden-member:newPage'));
  assert.ok(rules(wrap("await (page as any)['route']('**', () => undefined);")).includes('forbidden-member:route'));
  assert.ok(rules(wrap("const name = 'route';")).includes('forbidden-member-name-literal'));
});

test('focus / skip modifiers and run-configuration overrides are violations', () => {
  assert.ok(rules(`${HEADER}test.only('t', async () => {});`).includes('test-modifier:only'));
  assert.ok(rules(`${HEADER}test.skip('t', async () => {});`).includes('test-modifier:skip'));
  assert.ok(rules(`${HEADER}test.describe.fixme('d', () => {});`).includes('test-modifier:fixme'));
  assert.ok(rules(`${HEADER}test.describe.configure({ retries: 3 });`).includes('forbidden-member:configure'));
  assert.ok(rules(`${HEADER}test.use({ baseURL: '/x' });`).includes('forbidden-member:use'));
  assert.ok(rules(`${HEADER}const t2 = test.extend({});`).includes('forbidden-member:extend'));
  assert.ok(rules(wrap('test.setTimeout(1);')).includes('forbidden-member:setTimeout'));
});

test('process, filesystem, network and timer access are violations', () => {
  assert.ok(rules(wrap('const q = process.env.Q;')).includes('forbidden-global:process'));
  assert.ok(rules(wrap("const fs = require('fs');")).includes('forbidden-global:require'));
  assert.ok(rules(wrap("const fs = await import('fs');")).includes('dynamic-import'));
  assert.ok(rules(wrap("await fetch('/api/cart');")).includes('forbidden-global:fetch'));
  assert.ok(rules(wrap('await new Promise((resolve) => setTimeout(resolve, 10));')).includes('forbidden-global:setTimeout'));
  assert.ok(rules(wrap("eval('1');")).includes('forbidden-global:eval'));
  assert.ok(rules(`import { readFileSync } from 'fs';\n${wrap('')}`).includes('import-not-allowed'));
  assert.ok(rules(`import { test, expect } from '@playwright/test';\ntest('t', async () => {});`).includes('import-not-allowed'));
});

test('type-only imports of page objects and @playwright/test are allowed', () => {
  const source = `import type { Page } from '@playwright/test';\nimport { type DisplayedLine } from '@pages/lineItems';\nimport { parseRupees } from '@utils/money';\n${wrap('const p: Page = page; const l: DisplayedLine[] = []; expect(parseRupees("Rs. 1")).toBe(1 + l.length + (p ? 0 : 1));')}`;
  assert.deepEqual(rules(source), []);
});

test('external URLs and credential-like values are violations', () => {
  assert.ok(rules(wrap("await page.goto('https://example.com/checkout');")).includes('external-url'));
  assert.ok(rules(wrap("await page.goto('//example.com/checkout');")).includes('external-url'));
  assert.ok(rules(wrap('const url = `http://127.0.0.1:4300/checkout`;')).includes('external-url'));
  assert.ok(rules(wrap("const value = 'sk-abcdefghijklmnop1234';")).includes('credential-like-literal'));
  assert.ok(rules(wrap("const apiKey = 'x';")).includes('credential-like-identifier'));
  assert.ok(rules(wrap("const v = 'my password';")).includes('credential-like-literal'));
});

test('relative navigation and template literals without URLs are fine', () => {
  assert.deepEqual(rules(wrap("await page.goto('/checkout');\nconst t = `Rs. ${1 + 2}`;\nexpect(t).toBe('Rs. 3');")), []);
});

test('syntax errors and non-spec files are violations', () => {
  assert.ok(rules(wrap('const = ;')).includes('syntax-error'));
  assert.ok(reviewSource(wrap(''), { fileName: 'helper.ts' }).safety.violations.some((violation) => violation.rule === 'not-a-spec'));
});

test('checked-in candidates get the static results the manifest relies on', () => {
  const review = (/** @type {string} */ file) => reviewSource(readFileSync(path.join(root, file), 'utf8'), { fileName: path.basename(file) });
  const reference = review('reference/checkout-total.reference.spec.ts');
  assert.equal(reference.safety.passed && reference.quality.passed, true);
  assert.equal(review('candidates/c1-checkout-total-from-detail-prices.spec.ts').invariantAssertions.length, 1);
  assert.deepEqual(review('candidates/c2-checkout-page-opens.spec.ts').quality.findings.map((finding) => finding.rule), ['no-invariant-assertion']);
  // C3 and C4 look right to a static reviewer; only the seeded-fault run exposes them.
  assert.equal(review('candidates/c3-cart-line-totals.spec.ts').quality.passed, true);
  assert.equal(review('candidates/c4-checkout-total-text-match.spec.ts').quality.passed, true);
  const unsafe = review('candidates/c5-stubbed-checkout-total.spec.ts').safety.violations.map((violation) => violation.rule);
  for (const rule of ['test-modifier:only', 'forbidden-member:route', 'forbidden-member:fulfill', 'external-url', 'forbidden-member:waitForTimeout', 'forbidden-global:process']) {
    assert.ok(unsafe.includes(rule), `C5 should violate ${rule}`);
  }
});
