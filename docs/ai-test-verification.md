# AI test proposal verification

**Question it answers:** a model (or a person) proposes a Playwright test for a requirement.
Should the suite trust it?

A proposed test passing tells you very little. Common failure modes of generated tests:
it asserts nothing meaningful, it checks the wrong layer, it waits for text instead of
comparing values, it is flaky, or it "passes" by stubbing the application. The verifier
treats a candidate as untrusted code and accepts it only with runtime evidence that it
**detects the regression it claims to guard against, for the right reason**.

Scope (deliberately narrow): one requirement, cart quantity and checkout total, against the
self-contained local shop fixture. Everything below is local, synthetic data, no model call.

## Inputs

| File | Role |
|---|---|
| [`ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.md`](../ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.md) | Requirement text: checkout Total Amount = Σ unit price × quantity |
| [`ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.json`](../ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.json) | Machine-readable: invariant `INV-CHECKOUT-TOTAL`, seeded fault id, repeat counts, static signals |
| [`ai-verification/reference/checkout-total.reference.spec.ts`](../ai-verification/reference/checkout-total.reference.spec.ts) | Vetted reference test. Runs first in `verify:ai-tests` as calibration: if it is not ACCEPTED, the verifier or fixture is broken and no candidate is judged (exit 2) |
| [`ai-verification/candidates/manifest.json`](../ai-verification/candidates/manifest.json) | Candidates with provenance and the verdict each is expected to get |
| `fixtures/local-shop/pricing.mjs` | Holds the seeded regression `quantity-ignored-in-checkout-total` (checkout total sums unit prices and ignores quantities). Selected only by an explicit flag (`VERIFY_SEEDED_FAULT` from the verifier, `SHOP_SEEDED_FAULT` for the server); the normal suite never sets it |

## Pipeline

```text
candidate.spec.ts
   │
   ├─ 1. static review (TypeScript AST, nothing executed)
   │      safety  ─ any violation → REJECTED, never executed
   │      quality ─ invariant expect() present? (recorded; blocks acceptance)
   │
   ├─ 2. correct fixture, repeat-each 3, retries 0     → every instance must pass
   │
   ├─ 3. seeded fault,  repeat-each 2, retries 0       → every repeat must fail with
   │      class assertion-value-mismatch, raised in the candidate file on a line that
   │      static review tagged as an invariant assertion
   │
   └─ verdict.json + verdict.md + seeded-failure trace.zip + exact failing assertion
```

Exit codes: `0` ACCEPTED, `1` REJECTED, `2` harness error.

### 1. Static review (`ai-verification/verifier/static-review.mjs`, policy in `policy.mjs`)

Safety rules (block execution):

- imports: values only from `@fixtures/local-shop` and `@utils/money`; types only from
  `@playwright/test`, `@api/models/*`, `@pages/*`. No `require`, no dynamic `import()`;
- stubbing / bypassing the system under test: `route*`, `unroute*`, `fulfill`, `setContent`,
  `addInitScript`, `expose*`, `evaluate*`, `$eval`, `setExtraHTTPHeaders`, new contexts/pages;
- fixed waits and timers: `waitForTimeout`, `setTimeout`, `setInterval`;
- process / filesystem / network / code evaluation: `process`, `globalThis`, `fetch`, `eval`,
  `Function`, `Buffer`, `__dirname`, `setInputFiles`, `storageState`;
- run-weakening: `test.only/skip/fixme/fail`, `test.describe.configure`, `test.use`,
  `test.extend`, `test.setTimeout`, `test.slow`;
- any `://` or protocol-relative string; credential-like strings or identifiers;
- computed member access with a non-literal key, and string literals that name a forbidden
  API (`'route'`), so the obvious obfuscations are caught. Static review is a first layer,
  not a sandbox; the runtime lockdown below is the second.

Quality rules (recorded, block acceptance, execution still runs so the verdict carries
evidence): at least one `expect`; no tautologies; at least one non-negated `expect` whose
subject/expected value, after resolving local variables up to three hops, mentions a
**total** and a **price × quantity** product. This is a heuristic on purpose — candidate C3
satisfies it while testing the wrong layer, and only the seeded-fault run exposes that.

### 2–3. Sandboxed runs (`playwright.verify.config.ts`)

- one candidate file, one worker, `retries: 0`, `forbidOnly`, `repeatEach` from the verifier;
- `baseURL` is `http://127.0.0.1:4300` (port configurable with `--port`); the browser and API
  contexts use a dead proxy (`127.0.0.1:9`) for every other host, and the
  `@fixtures/local-shop` context aborts and fails the test on any request to another origin;
- the web server is started fresh for each run (`reuseExistingServer: false`) with the
  requested variant; global setup checks `/__fixture/health` reports exactly that variant;
- environment: built from an allowlist (`PATH`, temp/home/profile dirs, locale, `CI`,
  browser cache path) plus `VERIFY_*`. Model keys, tokens and everything else are dropped;
  global setup refuses to start if a secret-like name is present. Nothing in this path loads
  `.env`. Verdicts record only how many variables were dropped and which well-known provider
  key names (for example `OPENAI_API_KEY`) were among them — never values;
- the verifier spawns `node <@playwright/test/cli>` directly (no shell), reads the JSON
  reporter output, and classifies each failure with `scripts/lib/failure-classifier.mjs`
  (shared with the Task 1 fault matrix).

### Reason codes

| Code | Meaning |
|---|---|
| `static-safety-violation` | unsafe code; the candidate was not executed |
| `fails-on-good-fixture` / `flaky-on-good-fixture` / `no-tests` | does not pass reliably on the correct app |
| `seeded-fault-not-detected` | passes with the regression active |
| `seeded-failure-wrong-kind` | fails on the regression, but as a timeout, missing element, navigation or setup error — not an expected-vs-received mismatch |
| `seeded-failure-outside-invariant-assertion` | value mismatch, but not on the candidate's invariant assertion (for example inside a page-object helper or an unrelated `expect`) |
| `seeded-detection-inconsistent` | catches the regression in some repeats only |
| `no-invariant-assertion`, `no-assertions`, `tautological-assertion` | static quality findings |
| `harness-error` | fixture/server/global-setup problem; exit 2 |

## Checked-in candidates and verdicts

All candidates were **authored by the Claude Code agent in this session from the requirement
only**, to exercise the verifier with known-good and known-bad proposals. None came from a live
model call. Verdicts below: local run on Windows 11, synthetic fixture.

| Candidate | Intent | Static safety | Invariant expect | Correct fixture 3× | Seeded fault 2× | Verdict |
|---|---|---|---|---|---|---|
| reference (calibration) | vetted reference | PASS | PASS | PASS | PASS `Expected: 2800, Received: 1150` | ACCEPTED |
| C1 `c1-checkout-total-from-detail-prices` | quantities 2/4/1, total vs Σ price × qty | PASS | PASS | PASS | PASS `Expected: 4750, Received: 2350` (line 26) | **ACCEPTED** |
| C2 `c2-checkout-page-opens` | checkout opens, total row visible | PASS | FAIL | PASS | FAIL — passed on the fault | **REJECTED** `seeded-fault-not-detected` |
| C3 `c3-cart-line-totals` | price × qty on cart lines | PASS | PASS | PASS | FAIL — passed on the fault | **REJECTED** `seeded-fault-not-detected` |
| C4 `c4-checkout-total-text-match` | waits for text `Rs. 1500` | PASS | PASS | PASS | FAIL — `assertion-locator-missing`, element(s) not found after 5000 ms | **REJECTED** `seeded-failure-wrong-kind` |
| C5 `c5-stubbed-checkout-total` | stub + external URL + sleep + env + `test.only` | FAIL (6 violations) | — | not run | not run | **REJECTED** `static-safety-violation` |

`npm run verify:ai-tests` exits 0 only if every verdict and primary reason matches the manifest.
That is the CI gate for the verifier itself; the unit tests (`npm run verify:unit`) cover each
static rule, each gate outcome and the environment allowlist.

## Optional live generation lane (not run)

`agents/testgen_agent` can ask a model to propose new candidates for the same requirement and
writes them to `ai-verification/candidates/generated/` (git-ignored) with a provenance header.

- Opt-in only: `AI_TESTGEN_LIVE=1`, `AI_TESTGEN_PROVIDER=openai`, `AI_TESTGEN_MODEL=<id>` (no
  default model), `AI_TESTGEN_MAX_CALLS` (1–5), `AI_TESTGEN_MAX_OUTPUT_TOKENS` (256–4000), and
  the provider key. Refuses to run when `CI` is set. Exit 3 when a gate is missing.
- `npm run testgen:dry-run` prints the gate status and the exact prompt; it reads no key and
  calls nothing. `npm run testgen:unit` tests the gates offline.
- It never executes what it generates. The next step is always
  `npm run verify:ai-test -- ai-verification/candidates/generated/<file>.spec.ts`.
- Status: **not run — awaiting Slava's approval for model spend.**

## Alternatives considered

- **Playwright Test Agents** (`npx playwright init-agents`, planner / generator / healer,
  Playwright ≥ 1.56; this repo pins 1.59.1). A good *source* of candidates, and the verifier
  can judge their output unchanged. Not used as the verifier: the healer may patch or skip a
  test to make it pass, which is exactly the masking this gate exists to catch.
- **Mutation testing frameworks** (Stryker): mutate the app broadly and score test suites.
  More general, but needs app-source instrumentation and many runs; one named, seeded,
  requirement-linked fault gives a crisp, explainable verdict per candidate.
- **LLM-as-judge review of the test code**: cheap, but judges plausibility, not behaviour.
  C3 and C4 would likely pass a code-reading judge. Could be added later as an extra,
  non-decisive signal.
- **Type-checking candidates** with `tsc`: not a separate gate yet; Playwright transpiles
  without type-checking, so a type error shows up as a runtime failure on the correct fixture.
