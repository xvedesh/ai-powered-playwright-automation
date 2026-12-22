# Demo: verifying AI-proposed Playwright tests

Everything in this demo runs offline against the synthetic local shop
(`fixtures/local-shop`, `http://127.0.0.1:4300`). No `.env`, no API key, no third-party site.
Results quoted below are from a local run on Windows 11 (Node 24.13, Playwright 1.59.1).

## Setup (once)

```bash
npm ci
npx playwright install chromium      # Linux: npx playwright install --with-deps chromium
```

Use a terminal without model keys. The verifier refuses to start while the environment has a
secret-looking variable (it prints the names, never values) — that refusal is part of the
point. In PowerShell, for that terminal only:

```powershell
Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
```

Only the commands below are used in the recording. Do not use `npm test`, `npm run test:api`,
`test:ui`, `test:analyze` or `analyzer:run` here: those external-lane wrappers enable the
analyzer's OpenAI enrichment whenever `OPENAI_API_KEY` is set (audit finding F13).

## 1. The problem (10 s)

A proposed test that passes tells you nothing about whether it would catch a bug. Show the
weak candidate — it passes on the correct app:

```bash
npm run verify:ai-test -- ai-verification/candidates/c2-checkout-page-opens.spec.ts
```

On screen (exit code 1):

```text
[verify] c2-checkout-page-opens: correct fixture gate PASS — 3/3 passed
[verify] c2-checkout-page-opens: seeded fault gate FAIL — all 2 test instance(s) PASSED with the seeded fault active — the candidate cannot tell a correct total from a wrong one
[verify] c2-checkout-page-opens: VERDICT REJECTED (seeded-fault-not-detected)
```

## 2. What was built (15 s)

Open `docs/ai-test-verification.md` (pipeline diagram) and the requirement
`ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.md`. Gates: static safety review →
3 passing runs on the correct app → 2 failing runs on the seeded regression
`quantity-ignored-in-checkout-total`, where every test must fail with an expected-vs-received
mismatch on its own equality invariant assertion. Say the boundary out loud: the static
review is a filter, not a sandbox — generated code from a model runs only in an isolated,
network-less environment (CI job `verify-isolated`).

## 3. Clean run (20 s) — the meaningful candidate is accepted

```bash
npm run verify:ai-test -- ai-verification/candidates/c1-checkout-total-from-detail-prices.spec.ts
```

On screen (exit code 0):

```text
[verify] c1-checkout-total-from-detail-prices: correct fixture gate PASS — 3/3 passed
[verify] c1-checkout-total-from-detail-prices: seeded fault gate PASS — seeded fault caught by an invariant assertion in 2/2 test instance(s)
[verify] c1-checkout-total-from-detail-prices: VERDICT ACCEPTED — seeded failure: Error: Total Amount must equal the sum of unit price x quantity. | Expected: 4750 | Received: 2350
```

Then open `ai-verification/reports/c1-checkout-total-from-detail-prices/verdict.md` and the
trace: `npx playwright show-trace ai-verification/reports/c1-checkout-total-from-detail-prices/seeded-failure-trace.zip`.

## 4. Failing runs (20 s) — what gets rejected and why

```bash
npm run verify:ai-tests
```

On screen (exit code 0 — every verdict matches its expectation; ~112 s locally):

```text
  c1-checkout-total-from-detail-prices     ACCEPTED
  c2-checkout-page-opens                   REJECTED  seeded-fault-not-detected
  c3-cart-line-totals                      REJECTED  seeded-fault-not-detected
  c4-checkout-total-text-match             REJECTED  seeded-failure-wrong-kind
  c5-stubbed-checkout-total                REJECTED  static-safety-violation
  c6-inverted-expected-failure             REJECTED  static-safety-violation
  c7-filter-escape                         REJECTED  static-safety-violation
  c8-strong-plus-weak                      REJECTED  seeded-detection-incomplete
  c9-one-sided-bound                       REJECTED  seeded-failure-outside-invariant-assertion
  c10-reads-fixture-variant                REJECTED  static-safety-violation
  c11-literal-quantity                     ACCEPTED
[verify-all] PASS — every verdict matches its expectation
```

Point at C3 (looks correct to a code reviewer, checks the wrong layer), C4 (fails only as
"element(s) not found" after 5 s) and C5 (not executed: `page.route` stub, external URL,
`waitForTimeout`, `process.env`, `test.only`). Then the review probes: C6–C10 are tests an
independent review wrote to break the first version (an inverted test, a filter escape, a
strong test carrying a weak one, a one-sided bound, a test that asked the server which build
it was) — the first version accepted four of them; C11 is a correct test it wrongly rejected.
Open `ai-verification/reports/summary.md`.

## 5. What it proves (10 s)

- The seeded regression itself is test-only and opt-in; the normal suite stays green:
  `npm run test:local` → `36 passed`.
- The same seeded fault through the failure analyzer, expected to fail:
  `npm run test:local:seeded` → exit 1, `4 failed`, report `reports/local-shop/fail-analysis.md`
  with every failure classified as "assertion mismatch".
- CI runs all of this on Ubuntu and Windows (`.github/workflows/ci.yml` — added, validated
  locally, not yet run remotely).

## Not part of the demo

The live generation lane (`agents/testgen_agent`) is opt-in and has not been run (not run —
awaiting Slava's approval for model spend). `npm run testgen:dry-run` shows the exact prompt
without reading a key or calling a model.
