# Coverage and integrity audit (Task 1)

Scope: Task 1 only (baseline, integrity findings, coverage matrix, repairs, before/after).
The AI test verification feature is documented separately (`docs/ai-test-verification.md`).

| Item | Value |
|---|---|
| Repository | https://github.com/xvedesh/ai-powered-playwright-automation |
| Baseline commit | `db74b35e13d56785752078bca8a2854638d1bfcd` (`main`, equal to `origin/main` on 2026-12-21) |
| Branch | `feature/ai-test-verification` |
| Environment | Windows 11 Pro 10.0.26200, Node 24.13.0, npm 11.11.0, Python 3.14.2 (`python`/`py`; `python3` is only the Microsoft Store alias), Playwright 1.59.1, Chromium 147.0.7727.15 (playwright chromium v1217) |
| Labels | Everything below is **local** (no remote CI run was observed). "External" = live third-party practice site `automationexercise.com`; "local shop" = the synthetic fixture added here. |

Evidence files: [`artifacts/baseline/`](artifacts/baseline/) and [`artifacts/after/`](artifacts/after/).

## 1. Baseline commands (at `db74b35`, before any edit)

| Command | Exit | Result | Evidence |
|---|---|---|---|
| `npm ci` | 0 | installed | `baseline/npm-ci.log` |
| `npx tsc --noEmit` (`npm run typecheck`) | 0 | clean | `baseline/typecheck.log` |
| `npx playwright test --list` | 0 | **57 tests in 8 files** (setup 1, api 1, integration-chromium 1, chromium 27, firefox 27) | `baseline/external-list.log` |
| `npx playwright test tests/ui-tests/google.spec.ts --list` | **1** | `Error: No tests found` (empty file) | `baseline/google-spec-list.log` |
| `npx playwright test --project=webkit --list` (what `npm run test:webkit` passes) | **1** | `Project(s) "webkit" not found` | `baseline/webkit-list.log` |
| `npm run python:setup` | **49** | `Python was not found` (`python3` → Windows Store alias) | `baseline/npm-run-python-setup.log` |
| `npm run analyzer:test` | **1** | `'.' is not recognized` (`./.venv/bin/python`) | `baseline/npm-run-analyzer-test.log` |
| `npm run test:api` (same for `test`, `test:ui`, `test:integration`, `test:analyze*`, `test:chromium`, `test:firefox`, `test:headed`, `analyzer:run`, `agent:run`) | **1** | POSIX interpreter path fails under `cmd.exe` | `baseline/npm-run-test-api.log` |
| `python -m agents.failure_agent.run_with_analysis ... tests/api-tests` (wrapper with system Python) | **1** | `FileNotFoundError: [WinError 2]` — bare `npx` is not spawnable on Windows | `baseline/wrapper-with-system-python.log` |
| `python -m agents.failure_agent.smoke_test` (system Python) | 0 | analyzer core works when reachable | `baseline/analyzer-smoke-with-system-python.log` |
| Read-only external subset (see §2), raw `playwright test`, chromium + api | 0 | **11 passed**, 0 failed/flaky/skipped | `baseline/external-readonly-subset.log`, `.summary.json` |

## 2. Inventory (counts from runner output)

External suite (`playwright.config.ts`, third-party site). Per the session safety rules, specs that
register accounts, submit personal-data/credential forms, change site state or place orders were
**not executed in this session (third-party site; opt-in)**. Read-only specs were run.

| Project | Discovered (`--list`) | Executed | Passed | Failed | Skipped | Not executed / blocked |
|---|---|---|---|---|---|---|
| setup (anonymous storage state, home page only) | 1 | 1 | 1 | 0 | 0 | 0 |
| api (`GET /api/productsList`) | 1 | 1 | 1 | 0 | 0 | 0 |
| integration-chromium (API → UI search) | 1 | 1 | 1 | 0 | 0 | 0 |
| chromium UI | 27 | 8 (homepage, TC7, TC8, TC9, TC18, TC19, TC25, TC26) | 8 | 0 | 0 | 19 opt-in: TC1–5 (accounts / login form), TC6 (contact form), TC10–11 (subscription e-mail), TC12, 13, 17, 22 (cart state on the third-party site), TC14–16, 20, 23, 24 (accounts + orders), TC21 (review form) |
| firefox UI | 27 | 0 | 0 | 0 | 0 | 27 not run in this session (lane scoped to Chromium; the same 19 would also be opt-in) |
| webkit UI | 0 (project missing) | — | — | — | — | blocked at baseline (no project) |
| `google.spec.ts` | 0 (empty file) | — | — | — | — | — |
| **Total Playwright** | **57** | **11** | **11** | **0** | **0** | **46** |
| Python analyzer smoke (`npm run analyzer:test`) | 1 script | 0 via npm (exit 1) | — | — | — | blocked on Windows by the script path |

After the repairs (same machine; local lane added):

| Suite | Discovered | Executed | Passed | Failed | Skipped | Evidence |
|---|---|---|---|---|---|---|
| External (unchanged list) | 57 | 11 (same read-only subset, now **through the npm wrapper** on Windows) | 11 | 0 | 0 | `after/external-readonly-subset-via-wrapper.log`, `.summary.json` |
| External webkit (opt-in, `PW_ENABLE_WEBKIT=1`) | 28 (`--list`) | 0 | — | — | — | `after/webkit-list.log` |
| **Local shop** (`npm run test:local`, retries=0) | **36** (local-api 18, local-chromium 18) | 36 | **36** | 0 | 0 | `after/npm-run-test-local.log`, `local-suite.junit.xml`, `local-suite.summary.json` |
| Fault matrix (`npm run test:local:faults`): control + 6 seeded faults × 36 tests | 7 runs | 7 | control 36/36; each fault detected | — | — | `after/fault-matrix.summary.md/.json` |
| Analyzer smoke (`npm run analyzer:test`) | 1 | 1 | 1 | 0 | 0 | `after/npm-run-analyzer-test.log` |
| Analyzer unit (`npm run analyzer:unit`) | 3 | 3 | 3 | 0 | 0 | `after/npm-run-analyzer-unit.log` |

## 3. Integrity findings

Each finding was shown by running the code, not only by reading it.

| # | Finding | Severity | How it was shown | Status |
|---|---|---|---|---|
| F1 | `tests/ui-tests/google.spec.ts` is empty (0 tests), yet the setup agent's headed/debug guidance (`framework_knowledge.py`) recommended `npx playwright test tests/ui-tests/google.spec.ts --headed/--debug` | Medium | `--list` on the file → `No tests found`, exit 1 | **Fixed**: file deleted (its name points at live Google, which the suite must not drive; there was no intent to recover); guidance now uses the read-only `homepage.spec.ts` |
| F2 | All analyzer-backed npm scripts and `python:setup` use `./.venv/bin/python` / `python3` | High (Windows) | exit 1 / 49 on Windows | **Fixed**: `scripts/python.mjs` resolves `.venv/Scripts/python.exe` or `.venv/bin/python`, else `$PYTHON`, `py -3`, `python3`, `python` (each probed, so the Store alias is skipped) |
| F3 | `run_with_analysis.py` spawns bare `npx` | High (Windows) | `FileNotFoundError [WinError 2]` | **Fixed**: `shutil.which("npx")` |
| F4 | The wrapper decodes Playwright's UTF-8 output with the locale codec (cp1252) | High, intermittent | after F3, a run crashed with `UnicodeDecodeError ... byte 0x81` (from a dotenv tip glyph that changes per run) | **Fixed**: `encoding="utf-8", errors="replace"`, stdout reconfigured, launcher sets `PYTHONUTF8=1`; same subset now passes through the wrapper (11/11) |
| F5 | `npm run test:webkit` targets a project that only exists as a comment | Low | `Project(s) "webkit" not found`, exit 1 | **Fixed**: WebKit project is opt-in via `PW_ENABLE_WEBKIT=1` (set by the script); default runs are unchanged (57 tests) |
| F6 | The failure analyzer ranks a plain `Expected: 3550 / Received: 1900` mismatch in an API project as **"network/API issue"** — keyword "api" in the project/file name outvotes the matcher output | Medium (wrong triage) | seeded run: 2 of 4 failures labelled network/API; new unit test fails on baseline scoring (`after/analyzer-unit-against-baseline-scoring.log`) | **Fixed**: structural signal (matcher line + Expected/Received in the test's own error) adds weight; after: 4/4 "assertion mismatch" (`after/seeded-fail-analysis.md`) |
| F7 | Weak assertions in the external UI suite: TC12 checks only that ≥2 names/prices/quantities/totals exist (never their values); TC13 uses `toContainText('4')` (passes for 14 or 40) and never checks the line total; TC22 checks only `length > 0`; TC19 "View & Cart Brand Products" has no cart step and only checks the URL and that the `.features_items` container is visible; TC18 checks URLs only; TC24 checks only that a download filename exists; **no test anywhere asserts a checkout or order total** (`CheckoutPage.expectTotalAmountVisible` is unused) | High (coverage hole) | code inspection plus the fault matrix: equivalent weak checks pass on the seeded faults, while the new value assertions fail | **Gap closed on the local lane** (G1–G6 below). External specs not rewritten: their cart/checkout flows cannot be exercised in this session |
| F8 | `BasePage.expectPath(pattern, recoveryPath)` treats landing on `/` as an ad interstitial and navigates to the target itself, so a page object can "pass" from the wrong page | Medium (masks navigation bugs) | probe: `page.goto('/')` then `productDetailPage.expectProductDetailsVisible()` → **passed** after 8.3 s, URL now `/product_details/1` (`after/probes.log`) | **Fixed for the local lane, annotated on the live lane** (follow-up after an independent review, which noted that two local tests — `ui/catalog-ui.spec.ts` and `integration/catalog-api-ui.spec.ts` — call `expectProductDetailsVisible()`, whose recovery path `/product_details/1` is the very product they open, so a wrong-page bug would have passed there too; the first version of this row wrongly said the local tests assert URLs directly). Now `@fixtures/local-shop` turns recovery off for every page object (`BasePage.disableNavigationRecovery()`), and when recovery fires on the external lane it adds a `navigation-recovery` test annotation and logs a warning. `ui/navigation-recovery.spec.ts` pins both: wrong page → fails locally; recovery enabled → passes from `/` and leaves the annotation. The earlier live run of 11 external specs (which includes TC8, product details) did not record annotations, so **it cannot be ruled out that TC8 passed through recovery** |
| F9 | `CartPage.removeProductAt` waits for a positional `nth(index)` row to hide; after removal the locator resolves to the next row, so every removal times out (10 s) and falls back to a count check | Low (slow) | probe: 10.6 s before, 0.7 s after on the same test (`after/probes.log`) | **Fixed**: row pinned by its `id`. Validated on the local lane; the external cart specs were not executed |
| F10 | `ProductsPage.viewCart()` / `clickContinueShopping()` use instant `isVisible()` checks, which race with the asynchronous add-to-cart modal | Low (flakiness risk) | inspection; new local tests needed an explicit wait (`addProductToCartById` waits for the modal) | New method added; existing methods unchanged |
| F11 | One API test only: responseCode 200, `length > 0`, first product shape. No error, negative, contract or boundary tests. `UsersService.verifyUser` has no test. The integration test checks only the first product's name | High (coverage hole) | inventory | **Gap closed on the local lane** (catalog contract, error contract, API-to-UI parity for all products) |
| F12 | Default config uses `retries: 1` in CI: a test that fails and then passes is reported flaky but the run is green | Medium | config inspection | External config unchanged (existing behaviour); local lane and verifier use `retries: 0` |
| F13 | The analyzer's OpenAI enrichment is automatic whenever `OPENAI_API_KEY` is set (opt-out, not opt-in) | Medium (cost/privacy) | `run_with_analysis.py` | Local lane scripts pass `--offline` (key removed from the child env); CI sets `FAILURE_ANALYZER_USE_OPENAI=false` and has no key. External commands keep the documented behaviour — **decision for Slava** |

No disabled tests (`test.skip/only/fixme`) and no assertion-free specs other than the empty file were found.

## 4. Coverage matrix

The external site cannot be instrumented or put into a known state, so the gaps were closed against a
self-contained fixture (`fixtures/local-shop`, contract in `fixtures/local-shop/CONTRACT.md`) that
reuses the same page objects and the documented practice-site API shapes.

| Critical workflow / rule | Expected assertions | Existing tests (baseline) | Gap | Repair (local lane test) | Regression proof (seeded fault → failing assertion) |
|---|---|---|---|---|---|
| G1 Checkout total = Σ unit price × quantity | total equals the sum over all lines (API summary, checkout page, order) | none | no total asserted anywhere | `checkout summary total equals sum of unit price x quantity` (API); `checkout page total amount equals sum of cart line totals` (UI); order total tests (API + UI) | `quantity-ignored-in-checkout-total` → 4/36 fail, e.g. `Expected: 3550 \| Received: 1900` |
| G2 Catalog API ↔ UI parity | every API product listed in the UI with identical id/name/price | first product's name visible after search | prices never compared; only one product | `every API product is listed in the UI catalog with the same price` | `catalog-price-drift-ui` → `"price": 1200` vs `"price": 1300` |
| G3 Search correctness | every result matches the term; UI = API | TC9: `some()` result contains "blue" | unrelated results pass | `searchProduct returns only products matching the term`; `UI search shows exactly the API search results` | `search-ignores-term` → 2 fail (unrelated products listed) |
| G4 API error contract | unsupported method → 405; missing param → 400; unknown id → 404; malformed id → 400; unknown route → JSON 404 with `Allow` on 405 | none | no negative tests | catalog-contract spec (7 tests) | `method-not-allowed-accepted` → `Expected: 405 \| Received: 200` |
| G5 Quantity boundaries | 1 and 99 accepted; 0, −1, 100, 2.5, "abc", null rejected; accumulation > 99 rejected; cart unchanged; UI inline error | TC13 sets 4 | no boundary or negative quantity test | `accepts the quantity boundaries 1 and 99`; `rejects out-of-range or non-integer quantities`; `invalid quantity is rejected in the UI` | `cart-quantity-validation-missing` → `Expected: 400 \| Received: 201` |
| G6 Remove from cart | line removed, cart repriced, empty state, API agrees with UI | TC17: count decreases (external, not run) | no repricing / API agreement | `removing a line deletes it and reprices the cart`; `removing a product in the UI updates the cart` | `remove-from-cart-noop` → 2 fail |
| Cart line pricing | line total = price × qty; same product accumulates; update reprices | TC12 counts only | values never checked | 4 cart API tests + `cart shows unit price, quantity and line total` | covered by G1/G5/G6 faults |
| Product detail | name, category, price, brand equal the API | TC8: fields visible | values not compared | `product detail page shows the API name, price and brand` | — |
| Brand / category filter | lists exactly that brand's products | TC19/TC18: URL only | content unchecked | `brand filter lists only products of that brand` | — |
| Order placement | 201, total frozen, cart emptied, 409 on empty cart, 404 unknown order | TC14–16, 24 (external, accounts + payment; not run) | not runnable offline | 3 order tests (API + UI) | G1 fault fails both order-total tests |
| Session isolation / parallelism | carts isolated per client | none | parallel interference unchecked | `carts are isolated per client session` | — |
| Offline guarantee | lane never contacts another origin | none | — | `@fixtures/local-shop` egress guard: the browser context aborts, and the API request contexts refuse, any origin other than the fixture's (other loopback ports included) and the harness-only `/__fixture/*`; any attempt fails the test (`integration/egress-guard.spec.ts`, 4 tests) | — |
| Failure triage (analyzer) | assertion mismatch classified as such | smoke test only | misclassification (F6) | `agents/failure_agent/tests/test_scoring_engine.py` (3 tests) | fails on baseline scoring |
| Platforms / browsers | | external: chromium, firefox; webkit missing | Windows scripts broken; no CI | Windows scripts fixed and run here; CI matrix ubuntu + windows added (not yet run remotely); webkit opt-in | — |

## 5. Line and branch coverage

| Lane | Tool | Scope (denominator) | Before | After |
|---|---|---|---|---|
| External site | — | third-party server code | unmeasured (cannot be instrumented) | unmeasured |
| Framework TypeScript (page objects, services) | — | test code, not product code | unmeasured | unmeasured |
| Local shop fixture, server side, under `npm run test:local` | Node 24.13 built-in V8 coverage (`node --test --experimental-test-coverage`, via `npm run test:local:coverage`) | `fixtures/local-shop/{app,catalog,pricing,views}.mjs` — the files the coverage harness loads (excludes `faults.mjs`, which only `server.mjs` imports, the `server.mjs` CLI entry and browser-side `static/shop.js`) | n/a (fixture did not exist) | **lines 94.6 % (788/833), branches 82.08 % (174/212), functions 94.74 % (54/57)** |

Uncovered lines are mostly the seeded-fault branches (by design they only run in the fault matrix),
413/415 body errors and a few defensive paths. Per file: app 90.09 % / 79.01 %, catalog 100 % / 100 %,
pricing 97.10 % / 81.82 %, views 100 % / 92.31 % (`after/coverage-summary.txt`, `coverage-summary.json`; final run on
this branch, 36 tests — the first version measured 93.16 % / 81.34 % with 30).

## 6. Repairs made

- `scripts/python.mjs` (cross-platform interpreter resolution, `--setup`, `--offline`, `--env`); all
  Python npm scripts switched to it. `run_with_analysis.py`: `npx` resolution + UTF-8 decoding.
  `setup_agent/tools/env.py`: `.cmd` shim resolution and a usable-interpreter check.
- `google.spec.ts` removed; setup-agent guidance repointed. WebKit project opt-in (`PW_ENABLE_WEBKIT=1`).
- Analyzer scoring: structural assertion signal + unit tests (`npm run analyzer:unit`).
- `CartPage.removeProductAt` pinned by row id.
- New: `fixtures/local-shop` (Node stdlib server, contract, six seeded faults), `playwright.local.config.ts`
  (retries 0, global health guard), `src/fixtures/local-shop.ts` (offline network guard),
  `CartService`, `ProductsService.searchProducts/getAllBrands`, `ApiClient.send`, page-object readers
  (`CartPage.getLines`, `CheckoutPage.getOrderLines/getTotalAmount/placeOrder`, `ProductDetailPage.getPrice/getBrand/addToCartAndConfirm`,
  `ProductsPage.getListedProducts/addProductToCartById`, `OrderConfirmationPage`), 36 local tests (incl. 4 egress-guard and
  2 navigation-recovery tests added after the review),
  `scripts/fault-matrix.mjs`, `scripts/coverage-local.mjs`, `.github/workflows/ci.yml`.

## 7. Before vs after

| Measure | Before | After |
|---|---|---|
| Playwright tests discovered | 57 (external only) | 93 (57 external + 36 local) |
| Executed in this session | 11 (external read-only) | 47 (11 external read-only + 36 local), plus 7 fault-matrix runs |
| Passed / failed / flaky | 11 / 0 / 0 | 47 / 0 / 0 |
| Dedicated API tests | 1 (happy path) | 1 external + 18 local (contract, negative, boundary, cart, checkout, orders) |
| API-to-UI tests | 1 (first product name) | 1 external + 4 local (full catalog parity, search parity, API→UI cart, UI→API quantity) |
| Checkout/order total assertions | 0 | 4 |
| Seeded regressions detected | n/a | 6 / 6 (each by its named gap tests, via value assertions) |
| npm scripts runnable on Windows | 6 of 21 (`test:raw`, `test:setup`, `test:debug`, `test:ui-mode`, `report`, `typecheck`); the other 15 fail on the POSIX interpreter path | all 15 switched to `scripts/python.mjs`; verified here: `python:setup`, `analyzer:test`, `analyzer:run`, and the wrapper path used by `test`/`test:*` (read-only subset, 11/11). `agent:run` (interactive) and the account-creating external runs were not executed |
| Line / branch coverage | unmeasured | fixture: 94.6 % / 82.08 % (server side) |
| CI workflow | none | `.github/workflows/ci.yml` — added, YAML parsed and every command run locally; **not yet run remotely** |

## 8. Blocked or not-run lanes

| Lane | Status | Exact requirement to run it |
|---|---|---|
| External specs that create accounts / submit forms / place orders (19 chromium + 27 firefox) | not executed in this session (third-party site; opt-in) | Slava's decision to run against `automationexercise.com`: `npm run test:chromium` / `test:firefox`, or the CI `workflow_dispatch` input `run_external_suite=true` |
| External firefox lane | not run | `npx playwright install firefox`, then `npm run test:firefox` (same third-party caveat) |
| External webkit lane | not run | supported OS (Windows/Linux/macOS 13+), `npx playwright install webkit`, `npm run test:webkit` |
| Analyzer OpenAI enrichment | not run (no paid model calls) | runs whenever `OPENAI_API_KEY` is set — `FAILURE_ANALYZER_USE_OPENAI` defaults to true, see F13 — so every analyzer lane in this audit used the offline wrappers (`--offline`, which removes the key from the child env — case-insensitively since the review fix; the key on this machine is upper-case, so earlier runs were not affected) or `FAILURE_ANALYZER_USE_OPENAI=false`; a live enrichment run is awaiting Slava's approval for model spend |
| Setup agent (`npm run agent:run`) | not run (interactive REPL; with a key it calls OpenAI) | interactive terminal; key optional |
| GitHub Actions | added, validated locally, not yet run remotely | push the branch |

## 9. Follow-up after an independent review

An independent review of this branch (agent-run, same session) checked the audit's claims against
the code. Corrections made here:

- **F8 overstated the fix.** The first version said the new local tests assert URLs/content
  directly. Two of them (`ui/catalog-ui.spec.ts` line 12, `integration/catalog-api-ui.spec.ts`
  line 55) call `expectProductDetailsVisible()`, whose recovery path `/product_details/1` is the
  very product they open, so a wrong-page bug would have passed. Recovery is now off for every
  page object in the local lane, annotated when it fires on the external lane, and pinned by
  `ui/navigation-recovery.spec.ts`. The live run of 11 external specs (which includes TC8) did not
  record annotations, so it cannot be ruled out that TC8 passed through recovery.
- **Offline guarantee was browser-only.** `request` / `page.request` could reach other loopback
  ports; the egress guard now covers the API request contexts and the harness-only `/__fixture/*`.
- **§8 analyzer row** said `FAILURE_ANALYZER_USE_OPENAI=true` was needed; it defaults to true.
- **`after/probes.log`** labelled the `removeProductAt` probe F10; it is F9 (table above).
- **`scripts/coverage-local.mjs`** listed `faults.mjs` in scope although the harness never loads it.
- **Key removal** in the offline wrappers was case-sensitive (`delete env.OPENAI_API_KEY`); Windows
  names are not. Now case-insensitive (`scripts/lib/env.mjs`, unit-tested).

All numbers in §2, §4, §5 and §7 are from the final run on this branch (36 local tests); the evidence
files in `artifacts/after/` were refreshed from that run.

