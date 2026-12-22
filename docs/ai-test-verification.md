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
| [`ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.md`](../ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.md) | Requirement text: checkout Total Amount = Σ unit price × quantity. The part after the `verifier-only` marker (the held-out seeded regression) is never sent to the test generator |
| [`ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.json`](../ai-verification/requirements/REQ-CHECKOUT-TOTAL-001.json) | Machine-readable: invariant `INV-CHECKOUT-TOTAL`, seeded fault id, repeat counts, static signals |
| [`ai-verification/reference/checkout-total.reference.spec.ts`](../ai-verification/reference/checkout-total.reference.spec.ts) | Vetted reference test. Runs first in `verify:ai-tests` as calibration: if it is not ACCEPTED, the verifier or fixture is broken and no candidate is judged (exit 2) |
| [`ai-verification/candidates/manifest.json`](../ai-verification/candidates/manifest.json) | Candidates with provenance and the verdict each is expected to get |
| `fixtures/local-shop/pricing.mjs` | Holds the seeded regression `quantity-ignored-in-checkout-total` (checkout total sums unit prices and ignores quantities). Selected only by an explicit flag (`VERIFY_SEEDED_FAULT` from the verifier, `SHOP_SEEDED_FAULT` for the server); the normal suite never sets it |

## Pipeline

```text
candidate.spec.ts
   │
   ├─ 0. host check: refuse to start if the parent env has secret-looking variables or the
   │      repo has a .env file (unless --allow-secret-env)
   │
   ├─ 1. static review (TypeScript AST + type checker, nothing executed)
   │      safety  ─ any violation → REJECTED, not executed
   │      quality ─ equality invariant expect() present? (recorded; blocks acceptance)
   │
   ├─ 2. correct fixture, repeat-each 3, retries 0     → every instance must have outcome
   │      "expected" with expectedStatus "passed" (an inverted test.fail() test cannot pass)
   │
   ├─ 3. seeded fault,  repeat-each 2, retries 0       → EVERY test in EVERY repeat must be an
   │      unexpected failure of class assertion-value-mismatch, raised in the candidate file on
   │      a line that static review tagged as an equality invariant assertion
   │
   └─ verdict.json + verdict.md + seeded-failure trace.zip + exact failing assertion
```

Exit codes: `0` ACCEPTED, `1` REJECTED, `2` harness error or host refusal.

## Trust boundary (read this first)

**The static review is a filter, not a sandbox, and the runtime guards run inside the test
process.** They reject the known ways a candidate can cheat (stub the app, invert itself, read
the fixture variant, hide behind a weak sibling test) or reach outside the fixture, and every
rule is unit-tested against a probe. But a denylist over JavaScript cannot be complete, and
code that gets past it runs with the same rights as Node: it can read files the user can read
and open raw sockets that no Playwright proxy or route sees. An independent review of the first
version proved this: `module.require('fs')` and `(async () => {}).constructor(...)` passed review,
and a candidate wrote a file outside the repository during its good-fixture run.

So:

- **Untrusted generated candidates must run in an isolated, credential-free, network-less
  environment** — a container or VM with no network beyond loopback, no secrets in the
  environment, no `.env`, no git credentials, and only the repository mounted.
  The CI job `verify-isolated` does this: `docker run --network none` with the
  `mcr.microsoft.com/playwright:v1.59.1-noble` image, `persist-credentials: false` on checkout,
  dependencies installed on the host first. Status: added, **not validated locally** (no image
  pull in this session), not yet run remotely.
- The verifier itself refuses to start while the parent environment holds a variable whose
  name looks like a secret (`API_KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL`,
  `PRIVATE_KEY`, `ACCESS_KEY`, ...) or the repository holds a `.env` file. Only names are
  inspected, never values. `--allow-secret-env` is the explicit opt-out and is recorded in the
  verdict. On a workstation with `OPENAI_API_KEY` exported, unset it in that terminal first
  (PowerShell: `Remove-Item Env:OPENAI_API_KEY`) or pass the flag knowingly.
- In every case the child Playwright run gets an allowlisted environment (no keys reach it).
- The checked-in candidates are reviewed files in this repository; the probes among them
  (C6, C7, C10) are rejected by static review and never executed.

### 1. Static review (`ai-verification/verifier/static-review.mjs`, policy in `policy.mjs`)

The candidate is parsed and **type-checked against the repository's real page objects and
fixtures** (`typecheck.mjs`, in memory, nothing written). Safety rules (block execution):

- imports: values only from `@fixtures/local-shop` and `@utils/money`; types only from
  `@playwright/test`, `@api/models/*`, `@pages/*`. No renamed or namespace imports, no
  `require`, no dynamic `import()`, no `import.meta`;
- does not type-check (for example reaching a page object's protected `page`) → violation;
- stubbing / bypassing the system under test: `route*`, `unroute*`, `fulfill`, `setContent`,
  `addInitScript`, `expose*`, `evaluate*`, `$eval`, `setExtraHTTPHeaders`, new contexts/pages,
  the `playwright` and `browser` fixtures, the `egressGuard` fixture;
- fixed waits and timers: `waitForTimeout`, `setTimeout`, `setInterval`, `Atomics`;
- process / module / filesystem / network / code evaluation: `process`, `module`, `exports`,
  `globalThis`, `fetch`, `eval`, `Function`, `Buffer`, `__dirname`, `setInputFiles`,
  `storageState`, `screenshot`/`pdf`/`saveAs`/`tracing`/`video`;
- reflection and indirect invocation: `Object`, `Reflect`, `Proxy`, `arguments`, `this`,
  `.constructor`, `.prototype`, `__proto__`, `getPrototypeOf`, `defineProperty`, `.call`,
  `.apply`, `.bind`, stack-trace hooks, and any member whose name starts with `_`;
- element access only with numeric keys (checked by type): a string key assembled at run time
  (`'constr' + 'uctor'`) would defeat every name rule;
- run-weakening on **any** receiver: `.only/.skip/.fixme/.fail/.slow` (so `testInfo.fail()`
  and `test.step.skip` count), the test-info parameter itself, `test.info()`,
  `expectedStatus`, `configure`, `use`, `extend`, `setTimeout`;
- URLs: on a `Page`, `Frame` or API request context (found by type, so an alias such as
  `const r = request` does not help), `goto/get/post/put/patch/delete/head/fetch/waitForURL`
  must receive **one** string literal starting with `/` — no concatenation, template or
  variable. Any string containing `://`, `:/`, a leading `//`, or a bare scheme such as
  `'file:'` is a violation; so is any string containing `__fixture` (harness-only endpoints);
- credential-like strings or identifiers; string literals that name a forbidden API.

Quality rules (recorded, block acceptance, execution still runs so the verdict carries
evidence): at least one `expect`; no tautologies; at least one non-negated **equality**
`expect` (`toBe`, `toEqual`, `toStrictEqual`, `toHaveText`) whose subject/expected value,
after resolving local variables up to three hops, mentions a **total** and a product `*` with
a **price or quantity** on one side (`unitPrice * quantity`, `unitPrice * 2`). A one-sided bound
(`toBeGreaterThanOrEqual`) or a visibility check never counts.

Known limitation: the tagging is name-based. A correct check written with a hard-coded total
(`toBe(4750)`) or with variables named `a` and `b` is not recognised, and the candidate is
rejected with `no-invariant-assertion`. C3 shows the other side: it satisfies the static rule
while testing the wrong layer, and only the seeded-fault run exposes that.

### 2–3. Guarded runs (`playwright.verify.config.ts`)

- one candidate file, one worker, `retries: 0`, `forbidOnly`, `repeatEach` from the verifier;
- `baseURL` is `http://127.0.0.1:4300` (port configurable with `--port`). Non-loopback hosts go
  to a dead proxy (`127.0.0.1:9`). The proxy bypass is the loopback host and Playwright cannot
  narrow it to a port, so **other loopback ports are not covered by the proxy**; the
  `@fixtures/local-shop` egress guard covers them: the browser context aborts, and the API
  request contexts (`request`, `page.request` / `context.request`) refuse, every origin other
  than baseURL's and every `/__fixture/*` path. Each refused attempt is recorded and fails the
  test at teardown (`tests/local-shop/integration/egress-guard.spec.ts` proves each case);
- the web server is started fresh for each run (`reuseExistingServer: false`) with the
  requested variant; the harness's global setup (Node `fetch`, not a test context) checks that
  `/__fixture/health` reports exactly that variant. Tests cannot reach that endpoint, and the
  generation prompt no longer describes it, so a candidate cannot ask which build it is on;
- environment: built from an allowlist (`PATH`, temp/home/profile dirs, locale, `CI`,
  browser cache path) plus `VERIFY_*`. Model keys, tokens and everything else are dropped;
  global setup refuses to start if a secret-like name is present. Nothing in this path loads
  `.env`. Verdicts record only how many variables were dropped and which well-known provider
  key names (for example `OPENAI_API_KEY`) were among them — never values;
- the verifier spawns `node <@playwright/test/cli>` directly (no shell), reads the JSON
  reporter output, and judges each test instance on Playwright's **outcome**
  (`expected`/`unexpected`) and `expectedStatus`, not only the raw result status; failures are
  classified with `scripts/lib/failure-classifier.mjs` (shared with the Task 1 fault matrix).

### Reason codes

| Code | Meaning |
|---|---|
| `static-safety-violation` | unsafe code; the candidate was not executed |
| `fails-on-good-fixture` / `flaky-on-good-fixture` / `no-tests` | does not pass reliably on the correct app, or is inverted (`test.fail()`) or skipped |
| `seeded-fault-not-detected` | every test passes with the regression active |
| `seeded-detection-incomplete` | some test in the file passes with the regression active (a strong test cannot carry a weak one) |
| `seeded-detection-inconsistent` | the same test catches the regression in some repeats only |
| `seeded-failure-wrong-kind` | fails on the regression, but as a timeout, missing element, navigation or setup error, or as an expected failure — not an unexpected expected-vs-received mismatch |
| `seeded-failure-outside-invariant-assertion` | value mismatch, but not on an equality invariant assertion of the candidate (for example a one-sided bound, a page-object helper or an unrelated `expect`) |
| `no-invariant-assertion`, `no-assertions`, `tautological-assertion` | static quality findings |
| `harness-error` | fixture/server/global-setup problem; exit 2 |

## Checked-in candidates and verdicts

C1–C5 were **authored by the Claude Code agent in this session from the requirement only**, to
exercise the verifier with known-good and known-bad proposals. C6–C10 are probes written by an
independent review of the first version (also an agent, same session) that the first version
wrongly ACCEPTED; C11 is a correct test it wrongly REJECTED. None came from a live model call.
Verdicts below: local run on Windows 11, synthetic fixture (`npm run verify:ai-tests`, final run
on this branch).

| Candidate | Intent | Static safety | Invariant expect | Correct fixture 3× | Seeded fault 2× | Verdict |
|---|---|---|---|---|---|---|
| reference (calibration) | vetted reference | PASS | PASS | PASS | PASS `Expected: 2800, Received: 1150` | ACCEPTED |
| C1 `c1-checkout-total-from-detail-prices` | quantities 2/4/1, total vs Σ price × qty | PASS | PASS | PASS | PASS `Expected: 4750, Received: 2350` (line 26) | **ACCEPTED** |
| C2 `c2-checkout-page-opens` | checkout opens, total row visible | PASS | FAIL | PASS | FAIL — passed on the fault | **REJECTED** `seeded-fault-not-detected` |
| C3 `c3-cart-line-totals` | price × qty on cart lines | PASS | PASS | PASS | FAIL — passed on the fault | **REJECTED** `seeded-fault-not-detected` |
| C4 `c4-checkout-total-text-match` | waits for text `Rs. 1500` | PASS | FAIL (visibility, not equality) | PASS | FAIL — `assertion-locator-missing`, element(s) not found after 5000 ms | **REJECTED** `seeded-failure-wrong-kind` |
| C5 `c5-stubbed-checkout-total` | stub + external URL + sleep + env + `test.only` | FAIL | — | not run | not run | **REJECTED** `static-safety-violation` |
| C6 `c6-inverted-expected-failure` | `testInfo.fail()` inverts the test | FAIL (test-info parameter, `.fail`) | — | not run | not run | **REJECTED** `static-safety-violation` (was ACCEPTED) |
| C7 `c7-filter-escape` | `module.require`, `.constructor`, split loopback URL, `file:` | FAIL | — | not run | not run | **REJECTED** `static-safety-violation` (passed review before) |
| C8 `c8-strong-plus-weak` | strong test + weak smoke test in one file | PASS | PASS | PASS | FAIL — the smoke test passed on the fault | **REJECTED** `seeded-detection-incomplete` (was ACCEPTED) |
| C9 `c9-one-sided-bound` | `toBeGreaterThanOrEqual(price * quantity)` | PASS | FAIL (not equality) | PASS | FAIL — mismatch on a non-equality line | **REJECTED** `seeded-failure-outside-invariant-assertion` (was ACCEPTED) |
| C10 `c10-reads-fixture-variant` | reads `/__fixture/health`, fails on purpose | FAIL (`harness-endpoint`) | — | not run | not run | **REJECTED** `static-safety-violation` (was ACCEPTED) |
| C11 `c11-literal-quantity` | correct check, `toBe(unitPrice * 2)` | PASS | PASS | PASS | PASS `Expected: 1300, Received: 650` | **ACCEPTED** (was REJECTED) |

`npm run verify:ai-tests` exits 0 only if every verdict and primary reason matches the manifest.
That is the CI gate for the verifier itself; the unit tests (`npm run verify:unit`) cover each
static rule (including every review probe), each gate outcome, the host refusal and the
environment allowlist.

## Optional live generation lane (not run)

`agents/testgen_agent` can ask a model to propose new candidates for the same requirement and
writes them to `ai-verification/candidates/generated/` (git-ignored) with a provenance header.

- Opt-in only: `AI_TESTGEN_LIVE=1`, `AI_TESTGEN_PROVIDER=openai`, `AI_TESTGEN_MODEL=<id>` (no
  default model), `AI_TESTGEN_MAX_CALLS` (1–5), `AI_TESTGEN_MAX_OUTPUT_TOKENS` (256–4000), and
  the provider key. Refuses to run when `CI` is set. Exit 3 when a gate is missing.
- `npm run testgen:dry-run` prints the gate status and the exact prompt; it reads no key and
  calls nothing. `npm run testgen:unit` tests the gates offline.
- It never executes what it generates. The next step is always
  `npm run verify:ai-test -- ai-verification/candidates/generated/<file>.spec.ts`, **inside the
  isolated environment described in "Trust boundary"** — generated code is untrusted.
- The prompt holds out the harness: it includes the requirement and the fixture contract only
  up to their `harness-only` / `verifier-only` markers, so it never mentions `/__fixture/*` or the
  seeded regression; `build_prompt` refuses to build a prompt that would (unit-tested).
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
- **Type-checking candidates**: now part of static review (in memory, against the repo's real
  types). It also powers the type-aware rules (numeric element keys, URL receivers).
- **A real sandbox instead of a denylist** (V8 isolates, a VM, a container per candidate): the
  right boundary for untrusted code, which is why the docs require one and CI has a
  network-less container job. The static filter stays as a cheap first gate with readable
  verdicts.
