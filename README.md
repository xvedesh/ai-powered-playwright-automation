# AI-Powered Playwright Automation Framework

![Playwright](https://img.shields.io/badge/Playwright-E2E%20Automation-2EAD33?style=for-the-badge&logo=playwright)
![TypeScript](https://img.shields.io/badge/TypeScript-Strongly%20Typed-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![AI Diagnostics](https://img.shields.io/badge/AI-Automated%20Diagnostics-111827?style=for-the-badge)
![Enterprise Ready](https://img.shields.io/badge/Enterprise-Scalable%20by%20Design-0F766E?style=for-the-badge)

Enterprise-grade Playwright + TypeScript automation framework for UI, API, and integration testing. It is designed for modern quality engineering teams that need reliable execution, actionable diagnostics, and an architecture that can scale from local development to CI pipelines with self-healing-ready foundations.

The repository now includes three complementary AI workflows:

- a Setup / Troubleshooting Agent in `agents/setup_agent/` for guided onboarding, execution help, visible-run guidance, and report troubleshooting
- an AI Failure Analyzer in `agents/failure_agent/` for post-run root-cause analysis
- an **AI test proposal verifier** in `ai-verification/` that decides whether a proposed (for example AI-generated) test is trustworthy: it must pass on the correct app, fail on a seeded regression, and fail *for the right reason* — see [Verifying AI-proposed tests](#verifying-ai-proposed-tests)

## Two test lanes

| Lane | System under test | Config | Runs in CI | Notes |
|---|---|---|---|---|
| **Offline (default for CI and demos)** | `fixtures/local-shop` — a self-contained synthetic shop (Node standard library only, port 4300, contract in [`fixtures/local-shop/CONTRACT.md`](fixtures/local-shop/CONTRACT.md)) | `playwright.local.config.ts` | yes, Linux + Windows | deterministic, retries 0, no secrets, no network beyond 127.0.0.1 |
| **External (opt-in)** | `automationexercise.com`, a public third-party practice site | `playwright.config.ts` | manual `workflow_dispatch` only | several specs register throwaway accounts, submit forms and place test orders on that site; run them only if you accept that |

The quality audit behind the offline lane (baseline, integrity findings, coverage matrix, seeded-fault proof) is in [`docs/quality/coverage-audit.md`](docs/quality/coverage-audit.md).

## Verifying AI-proposed tests

A generated test that passes proves little: it may assert nothing, check the wrong layer, wait for text, or stub the app. `npm run verify:ai-test -- <spec>` accepts a candidate only if it

1. passes **static review** (TypeScript AST plus the type checker): no `page.route`/`fulfill` stubbing, no `waitForTimeout`, URLs only as one baseURL-relative literal, no harness endpoints, no `process`/`module`/reflection/filesystem access, no credentials, no `test.only/skip/fixme/fail/slow` on any receiver, no test-info parameter, only the local fixtures may be imported — a candidate that breaks a rule is not executed; and it has an **equality** `expect()` that relates a **total** to **unit price × quantity**;
2. **passes** on the correct fixture in 3 out of 3 runs, judged on Playwright's outcome (retries 0 — flakiness or an inverted `test.fail()` test is a rejection);
3. **fails** on the seeded regression `quantity-ignored-in-checkout-total` in **every test and every run**, and each failure is an **expected-vs-received mismatch raised by the candidate's own invariant assertion** (read from the Playwright JSON report) — not a timeout, a missing element, a setup error or a pass-on-retry.

Runs use a locked-down config (`playwright.verify.config.ts`): local baseURL only, an egress guard that refuses any other origin (other loopback ports included) and the harness-only `/__fixture/*` endpoints, an allowlisted environment (no API keys reach the candidate). Each run writes `ai-verification/reports/<id>/verdict.{json,md}`, the seeded-failure `trace.zip` and the exact failing assertion.

> **Trust boundary.** Static review is a filter, not a sandbox, and the guards run inside the test process: code that slips past the rules can read files and open sockets. **Run untrusted generated candidates only in an isolated, credential-free, network-less environment** (the CI job `verify-isolated` uses `docker run --network none`; see [docs/ai-test-verification.md](docs/ai-test-verification.md#trust-boundary-read-this-first)). The verifier refuses to start while the parent environment has secret-looking variables (e.g. `OPENAI_API_KEY`) or the repo has a `.env` file, unless `--allow-secret-env` is passed.

```bash
# PowerShell, if a model key is exported in this terminal: Remove-Item Env:OPENAI_API_KEY
npm run verify:ai-tests                     # calibrate on the vetted reference, then judge all checked-in candidates
npm run verify:ai-test -- ai-verification/candidates/c1-checkout-total-from-detail-prices.spec.ts
npm run verify:unit                         # verifier unit tests (node:test)
```

Checked-in candidates and their verdicts (local run, synthetic fixture; C1–C5 and C11 authored by the Claude Code agent from the requirement only, C6–C10 are probes from an independent review of the first version — no live model call):

| Candidate | What it does | Verdict | Why |
|---|---|---|---|
| `c1-checkout-total-from-detail-prices` | quantities 2/4/1, compares checkout total with Σ price × qty | ACCEPTED | seeded run: `Expected: 4750, Received: 2350` on its invariant `expect` |
| `c2-checkout-page-opens` | opens checkout, checks the total row is visible | REJECTED | `seeded-fault-not-detected` (passes on the broken app) |
| `c3-cart-line-totals` | asserts price × qty on cart lines only | REJECTED | `seeded-fault-not-detected` — looks right statically, checks the wrong layer |
| `c4-checkout-total-text-match` | waits for the text `Rs. 1500` | REJECTED | `seeded-failure-wrong-kind` — fails only as "element(s) not found" after 5 s |
| `c5-stubbed-checkout-total` | `page.route` stub, external URL, sleep, env, `test.only` | REJECTED | `static-safety-violation` — not executed |
| `c6-inverted-expected-failure` | `testInfo.fail()` inverts the test | REJECTED | `static-safety-violation` (the first version ACCEPTED it) |
| `c7-filter-escape` | `module.require`, `.constructor`, split loopback URL, `file:` URL | REJECTED | `static-safety-violation` (passed the first version's review) |
| `c8-strong-plus-weak` | a strong test plus a weak smoke test in one file | REJECTED | `seeded-detection-incomplete` (the first version ACCEPTED it) |
| `c9-one-sided-bound` | `toBeGreaterThanOrEqual(price * quantity)` | REJECTED | `seeded-failure-outside-invariant-assertion` (the first version ACCEPTED it) |
| `c10-reads-fixture-variant` | reads `/__fixture/health` and fails on purpose on the seeded build | REJECTED | `static-safety-violation` (the first version ACCEPTED it) |
| `c11-literal-quantity` | correct check written as `toBe(unitPrice * 2)` | ACCEPTED | seeded run: `Expected: 1300, Received: 650` (the first version REJECTED it) |

Details: [`docs/ai-test-verification.md`](docs/ai-test-verification.md). Demo script: [`docs/demo/DEMO.md`](docs/demo/DEMO.md).

The optional live generation lane (`agents/testgen_agent`, `npm run testgen:dry-run`) can ask a model to propose new candidates for the same requirement. It is opt-in only (`AI_TESTGEN_LIVE=1` plus provider, model id, max calls and max output tokens), refuses to run in CI, never executes what it writes, and has **not been run**: not run — awaiting Slava's approval for model spend.

## Value Proposition

This framework is built to do more than execute tests. It is designed to shorten debugging cycles, reduce operational noise, and improve delivery confidence through automated diagnostics and durable test architecture.

What makes it different:

- Automated Diagnostics that convert failed runs into structured root-cause analysis
- Reduced MTTR through AI-assisted failure triage and ownership-oriented reporting
- Enterprise Scalability through clean separation of UI, API, setup, fixtures, services, and diagnostics
- Self-healing-ready design with stable locator patterns, reusable workflows, and modular analyzer components
- Reliability-focused execution with infrastructure-level protections against flaky browser behavior

## AI-Powered Diagnostics

The AI Failure Analyzer is the primary differentiator of this framework. Instead of leaving teams with raw stack traces and scattered artifacts, failed runs are transformed into a clear diagnostic report that helps engineers move from symptom to likely cause faster.

### Why It Matters

- Reduces MTTR by generating automated root-cause analysis immediately after failed runs
- Correlates Playwright JSON output, logs, stack traces, and test artifacts
- Detects repeated patterns and clusters related failures
- Produces both human-readable Markdown and machine-consumable JSON outputs
- Works offline by default, with optional OpenAI enrichment for higher-quality narrative summaries

### How to Use AI Insights

Trigger analysis:

```bash
npm run test:analyze
```

Primary report location:

```text
reports/fail-analysis.md
```

How it works:

- Offline Rule-based analysis runs first and performs the core reasoning
- Optional OpenAI enrichment adds a higher-level summary when `OPENAI_API_KEY` is configured
- If OpenAI is unavailable, the analyzer still produces local reports without blocking execution

## Setup & Troubleshooting Agent

The setup assistant is a repository-aware Python CLI that mirrors the framework guidance in the README and can answer practical questions about setup, execution, headed runs, report lookup, and troubleshooting.

Typical use cases:

- first-time setup and prerequisite checks
- choosing the right test command for UI, API, or integration coverage
- running tests in headed or debug mode
- locating Playwright and AI diagnostic reports
- troubleshooting analyzer, environment, or execution issues

Run the assistant:

```bash
npm run agent:run
```

The assistant works best with `OPENAI_API_KEY` configured, but it still provides built-in framework guidance for the core setup and troubleshooting flows when the key is absent.

### Diagnostic Inputs

The analyzer evaluates available execution evidence, including:

- `artifacts/playwright-report.json`
- `artifacts/playwright-run.log`
- `test-results/`
- stack traces and assertion failures
- timeouts, locator failures, and setup failures
- screenshots, videos, and related error artifacts

### Diagnostic Outputs

Primary outputs:

- `reports/fail-analysis.md`
- `reports/fail-analysis.json`
- `reports/fail-analysis.status.json`

Supporting execution artifacts:

- `artifacts/playwright-report.json`
- `artifacts/playwright-run.log`

## Architecture & Tech Stack

The framework follows an enterprise testing architecture that separates concerns cleanly and supports long-term maintainability.

### Architecture Highlights

- `tests/` contains setup, UI, API, and integration suites with clear execution boundaries
- `src/pages/` implements page objects aligned to business workflows
- `src/api/` provides service abstractions so tests validate behavior, not raw HTTP plumbing
- `src/fixtures/` centralizes shared browser and dependency injection behavior
- `src/core/` contains cross-cutting capabilities such as auth state and browser protections
- `agents/failure_agent/` isolates the diagnostics engine into collectors, parsers, analyzers, and reporters
- `agents/setup_agent/` provides a repository-aware setup and troubleshooting assistant

### Tech Stack

- Playwright
- TypeScript
- Node.js
- Python
- OpenAI Python SDK
- dotenv

### Execution Model

Current Playwright project separation:

- `setup` for reusable authentication and browser state preparation
- `api` for service-level and contract-oriented validation
- `chromium` for UI coverage in Chrome
- `firefox` for UI coverage in Firefox
- `integration-chromium` for authenticated end-to-end integration flows

This model supports predictable scaling across local execution and CI while keeping setup, browser, and API responsibilities intentionally decoupled.

## Getting Started

### Prerequisites

- Node.js 18 or newer (22.5+ for `npm run test:local:coverage`; CI uses Node 24; verified locally on Node 24.13)
- Python 3.9 or newer for the agents (verified on 3.14 locally; CI uses 3.12). `npm run python:setup` finds `python`, `python3` or `py -3` itself, so it works on Windows, Linux and macOS
- Playwright browsers: `npx playwright install chromium` is enough for the offline lane (`--with-deps` on Linux)
- Platforms: Windows 11 and Linux (CI matrix). macOS is expected to work but was not exercised in this round

Quick start for the offline lane (no `.env`, no keys, no third-party site):

```bash
npm ci
npx playwright install chromium
npm run typecheck
npm run test:local          # 36 API, UI, API-to-UI and guard tests against the local shop (retries 0)
npm run test:local:faults   # proves each seeded regression is caught by its gap tests
npm run verify:ai-tests     # AI test proposal verifier on the checked-in candidates
```

### Installation

Install Node.js dependencies:

```bash
npm install
```

Install Playwright browsers:

```bash
npx playwright install
```

Create the local Python environment for diagnostics:

```bash
npm run python:setup
```

Create your environment file:

```bash
cp .env.example .env
```

### Recommended Environment Configuration

```env
BASE_URL=https://automationexercise.com
API_BASE_URL=https://automationexercise.com
AUTH_EMAIL=
AUTH_PASSWORD=
HEADLESS=true

OPENAI_API_KEY=
FAILURE_ANALYZER_USE_OPENAI=true
FAILURE_ANALYZER_OPENAI_MODEL=gpt-5.4
FAILURE_ANALYZER_OPENAI_TIMEOUT_SECONDS=45
FAILURE_ANALYZER_OPENAI_BASE_URL=https://api.openai.com/v1/responses
```

Environment behavior:

- `AUTH_EMAIL` and `AUTH_PASSWORD` are optional
- authenticated browser state is created when credentials are present
- a stable anonymous baseline state is created when credentials are absent
- OpenAI enrichment is optional and never replaces the offline analyzer
- OpenAI enrichment turns on automatically when `OPENAI_API_KEY` is set and `FAILURE_ANALYZER_USE_OPENAI` is not `false` — the offline lane scripts (`test:local:analyze`, `test:local:seeded`) remove the key from the child process, and CI sets `FAILURE_ANALYZER_USE_OPENAI=false` and provides no key
- the offline lane and the verifier never read `.env`

### Recommended Commands

```bash
npm test
npm run test:ui
npm run test:api
npm run test:integration
npm run test:chromium
npm run test:firefox
npm run test:analyze
npm run test:analyze:ci
```

Useful supporting commands:

```bash
npm run agent:run
npm run test:setup
npm run test:headed
npm run test:debug
npm run test:ui-mode
npm run analyzer:run
npm run analyzer:test
npm run typecheck
npm run report
```

Offline lane and verification commands:

```bash
npm run test:local            # local shop suite (local-api + local-chromium projects)
npm run test:local:api        # API contract / error / cart / checkout tests only
npm run test:local:ui         # UI and API-to-UI tests only
npm run test:local:analyze    # same, through the failure analyzer (offline)
npm run test:local:seeded     # seeded regression run - EXPECTED TO FAIL (shows the analyzer report)
npm run test:local:faults     # control + one run per seeded fault; exit 0 only if every fault is caught
npm run test:local:coverage   # fixture line/branch coverage (Node built-in V8 coverage)
npm run shop:start            # serve the fixture at http://127.0.0.1:4300 (SHOP_PORT to change)
npm run report:local          # open the local HTML report
npm run verify:ai-tests       # verifier calibration + checked-in candidates (CI gate)
npm run verify:ai-test -- <candidate.spec.ts>
npm run verify:unit
npm run analyzer:unit         # failure-analyzer classification unit tests
npm run testgen:unit          # live-lane gate tests (no network)
npm run testgen:dry-run       # print the test-generation prompt; no key read, no model call
npm run test:external:list    # list the external suite without running it
```

The seeded regressions are test-only fixture variants, selected only by `LOCAL_SHOP_SEEDED_FAULT` / `SHOP_SEEDED_FAULT` (or by the verifier); the normal suite never sets them, and its global setup refuses a server that reports a different variant.

WebKit is opt-in: `npm run test:webkit` sets `PW_ENABLE_WEBKIT=1` (install it first with `npx playwright install webkit`).

Worker scaling examples:

```bash
PLAYWRIGHT_WORKERS=4 npm run test:ui
PLAYWRIGHT_WORKERS=4 npm run test:analyze
PLAYWRIGHT_WORKERS=75% npm run test:ui
```

### Project Structure

```text
<project-root>/
├── .github/workflows/ci.yml      # offline lane (ubuntu + windows); external suite on manual dispatch
├── ai-verification/
│   ├── requirements/             # REQ-CHECKOUT-TOTAL-001 (.md + .json, invariant INV-CHECKOUT-TOTAL)
│   ├── reference/                # vetted reference test (verifier calibration)
│   ├── candidates/               # checked-in candidates + manifest.json (provenance, expected verdicts)
│   ├── harness/                  # global setup of the locked-down verify config
│   └── verifier/                 # static review (filter, not a sandbox), guarded runs, verdicts (+ node:test unit tests)
├── fixtures/local-shop/          # synthetic shop server, contract, seeded faults
├── scripts/                      # python launcher, fault matrix, coverage, shared runner/classifier
├── src/
│   ├── api/
│   ├── config/
│   ├── core/
│   ├── fixtures/                 # test.ts (external) and local-shop.ts (offline, network-guarded)
│   ├── models/
│   ├── pages/
│   └── utils/
├── test-data/
├── tests/
│   ├── api-tests/
│   ├── integration-tests/
│   ├── local-shop/               # offline lane: api/, ui/, integration/
│   ├── setup/
│   └── ui-tests/
├── agents/
│   ├── failure_agent/
│   ├── setup_agent/
│   └── testgen_agent/            # opt-in live lane (not run by default or in CI)
├── docs/
│   ├── quality/coverage-audit.md
│   ├── ai-test-verification.md
│   └── demo/DEMO.md
├── artifacts/
├── reports/
├── playwright.config.ts          # external suite
├── playwright.local.config.ts    # offline lane
├── playwright.verify.config.ts   # locked-down verifier config (used by the verifier only)
├── requirements.txt
└── README.md
```

## Anti-Flakiness & Reliability

Reliability in this framework is treated as an architectural concern, not a collection of isolated fixes. The design aims to create stable, repeatable execution in noisy real-world environments and provide a foundation for self-healing-ready automation.

### Reliability Architecture

The framework embeds anti-flakiness controls into shared infrastructure so every suite benefits consistently:

- Request-level ad and tracker suppression reduces interference from third-party scripts and injected overlays
- Shared overlay auto-dismiss behavior neutralizes common modal interruptions before they destabilize user flows
- Navigation recovery logic protects journeys from external URL fragment pollution such as `#google_vignette` (caveat: the same recovery treats landing on `/` as an interstitial and re-navigates, which can hide a wrong-page bug — finding F8 in the [audit](docs/quality/coverage-audit.md). It is turned off in the offline lane, and on the external lane every recovery adds a `navigation-recovery` annotation to the test)
- Storage-state based authentication minimizes repeated setup steps and reduces session instability
- Standardized `test.step(...)` usage improves observability and diagnostics quality in local and CI execution

### Locator Strategy as an Architectural Standard

Selector design is treated as a maintainability decision aligned to user intent and long-term resilience:

- `getByRole()` for controls and navigational elements
- `getByLabel()` and `getByPlaceholder()` for form interactions
- `getByText()` for business-content validation
- `getByAltText()` for visual identity elements
- `getByTestId()` only when semantic locators are insufficient
- CSS or ID selectors only when the application DOM requires a lower-level fallback

This strategy improves readability, reduces brittleness, and supports future self-healing and automated locator diagnostics.

## CI/CD Integration

The framework is designed for CI-first execution, artifact traceability, and fast diagnostic handoff.

### CI Execution Model

- Analyzer-backed commands generate structured failure reports as part of the execution flow
- JSON reporting enables downstream processing, dashboards, and future automated remediation workflows
- Status tracking through `reports/fail-analysis.status.json` makes analyzer progress explicit
- HTML report generation is configured with `open: 'never'` for non-interactive pipeline stability
- Retry, trace, screenshot, and video policies are already tuned for practical CI diagnosis

### GitHub Actions workflow

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) — added and validated locally (YAML parsed, every step's command run on Windows); not yet run on GitHub.

- `offline` job, matrix `ubuntu-24.04` + `windows-latest` (Ubuntu pinned: `ubuntu-latest` is 26.04, where the pinned Playwright cannot install Chromium): `npm ci`, Chromium install, typecheck, Python agents (venv, analyzer smoke + unit tests, live-lane gate tests), external suite `--list`, `test:local`, `test:local:faults`, `test:local:coverage`, `verify:unit`, `verify:ai-tests`, `testgen:dry-run`; uploads the Playwright reports, traces and verdicts as artifacts even on failure. No secrets are referenced and `FAILURE_ANALYZER_USE_OPENAI=false`.
- `verify-isolated` job (ubuntu): runs `npm run verify:ai-tests` inside `mcr.microsoft.com/playwright:v1.59.1-noble` with `docker run --network none`, no secrets and no git credentials in the mounted workspace — the environment untrusted generated candidates need. Added, not validated locally (no image pull in this session), not yet run on GitHub.
- `external` job: only on manual `workflow_dispatch` with `run_external_suite=true`, because it acts on a third-party site.

### Recommended Pipeline Commands

```bash
npm run typecheck
npm run test:local
npm run test:local:faults
npm run verify:ai-tests
npm run test:analyze:ci   # external suite (third-party site), opt-in
```

### Report Consumption Order After Failure

When a CI run fails, inspect artifacts in this order:

1. `reports/fail-analysis.status.json`
2. `reports/fail-analysis.md`
3. `reports/fail-analysis.json`
4. `artifacts/playwright-report.json`
5. `test-results/`

## Enterprise Outlook

The current architecture is intentionally positioned to evolve beyond test execution into a broader AI-assisted quality engineering platform.

Planned extension areas include:

- flaky-test triage agents
- locator repair suggestions
- CI comment publishing for failure summaries
- historical run comparison and failure clustering
- onboarding and troubleshooting assistants for test operators
