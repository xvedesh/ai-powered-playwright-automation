# Fail Analysis Report

## AI-Enhanced Summary
- OpenAI enhancement not configured. Offline rule-based analysis only.

## Executive Summary
- Total tests analyzed: 4
- Total failed tests: 4
- Grouped by category: {'assertion mismatch': 4}
- Grouped by project/browser: {'local-api': 2, 'local-chromium': 2}
- Grouped by likely ownership: {'unclear/shared': 4}
- Top recurring root causes: assertion mismatch (1 tests), assertion mismatch (1 tests), assertion mismatch (1 tests), assertion mismatch (1 tests)
- Top priority recommendations: Resolve assertion mismatch cluster, Resolve assertion mismatch cluster, Resolve assertion mismatch cluster, Resolve assertion mismatch cluster

## Shared Failure Clusters
### assertion mismatch:error: checkout total must equal the sum of unit price x quantity over all lines
- Likely shared root cause: assertion mismatch
- Affected tests: checkout summary total equals sum of unit price x quantity
- Confidence: high
- Recommended next action: Start with the highest-signal failing test in the cluster and validate whether the behavior is product or test drift.
### assertion mismatch:error: the order total must equal 2 x 1200 + 5 x 400 for this cart.
- Likely shared root cause: assertion mismatch
- Affected tests: placing an order freezes the checkout total and empties the cart
- Confidence: high
- Recommended next action: Start with the highest-signal failing test in the cluster and validate whether the behavior is product or test drift.
### assertion mismatch:error: checkout total amount must equal the sum of unit price x quantity.
- Likely shared root cause: assertion mismatch
- Affected tests: checkout page total amount equals sum of cart line totals
- Confidence: high
- Recommended next action: Start with the highest-signal failing test in the cluster and validate whether the behavior is product or test drift.
### assertion mismatch:error: checkout total must be 2 x 2200 + 1 x 750.
- Likely shared root cause: assertion mismatch
- Affected tests: placing an order shows a confirmation with the checkout total
- Confidence: high
- Recommended next action: Start with the highest-signal failing test in the cluster and validate whether the behavior is product or test drift.

## Per-Test Detailed Analysis
### checkout summary total equals sum of unit price x quantity [local-api]
- File: api/cart-checkout-api.spec.ts
- Retry index: 0
- Final status: unexpected
- Duration: 163 ms
- Failure type: assertion mismatch, network/API issue, browser-specific issue
- Confidence: high
- Ownership: unclear/shared
- Likely root cause: assertion mismatch
- Why this is likely: The strongest signal points to assertion mismatch because the failure evidence is centered on 'Error: Checkout total must equal the sum of unit price x quantity over all lines.' and the failing execution occurred in project 'local-api'.
- Alternative possibilities: network/API issue, browser-specific issue
- Key error lines: ['Error: Checkout total must equal the sum of unit price x quantity over all lines.', '\x1b[2mexpect(\x1b[22m\x1b[31mreceived\x1b[39m\x1b[2m).\x1b[22mtoBe\x1b[2m(\x1b[22m\x1b[32mexpected\x1b[39m\x1b[2m) // Object.is equality\x1b[22m', 'Expected: \x1b[32m3550\x1b[39m', 'Received: \x1b[31m1900\x1b[39m', 'at <repo>\\tests\\local-shop\\api\\cart-checkout-api.spec.ts:131:105']
- Stack trace fragments: ['at <repo>\\tests\\local-shop\\api\\cart-checkout-api.spec.ts:131:105']
- Log fragments: ['[2026-12-21T15:44:17+00:00] Wrapper started', '[2026-12-21T15:44:17+00:00] Command: C:\\Program Files\\nodejs\\npx.CMD playwright test -c playwright.local.config.ts', '\x1b[2m[WebServer] \x1b[22m[local-shop] local-shop@1.0.0 listening on http://127.0.0.1:4300 (SEEDED FAULT ACTIVE: quantity-ignored-in-checkout-total (test-only variant))', '[local-shop] local-shop@1.0.0 at http://127.0.0.1:4300: SEEDED FAULT "quantity-ignored-in-checkout-total" (test-only variant)', 'Running 36 tests using 8 workers', 'ok 1 [local-api] › tests\\local-shop\\api\\cart-checkout-api.spec.ts:9:7 › Local shop cart and checkout API › adding a line prices it as unit price x quantity (111ms)']
- Attachment references: [{'path': '<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-32a1b-um-of-unit-price-x-quantity-local-api\\error-context.md', 'exists': 'true', 'type': 'md'}, {'path': '<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-32a1b-um-of-unit-price-x-quantity-local-api\\trace.zip', 'exists': 'true', 'type': 'zip'}]
- Artifact paths: ['<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-32a1b-um-of-unit-price-x-quantity-local-api\\error-context.md', '<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-32a1b-um-of-unit-price-x-quantity-local-api\\trace.zip']
- Retry behavior: ['retry=0 status=failed']
- Likely test fix: ['Revalidate the expectation against current product behavior and test data.']
- Likely framework fix: []
- Likely environment/infra fix: []
- Likely product/app issue: ['Confirm whether the changed behavior is intentional or a regression.']
- Stabilization suggestion: []
### placing an order freezes the checkout total and empties the cart [local-api]
- File: api/cart-checkout-api.spec.ts
- Retry index: 0
- Final status: unexpected
- Duration: 174 ms
- Failure type: assertion mismatch, network/API issue, browser-specific issue
- Confidence: high
- Ownership: unclear/shared
- Likely root cause: assertion mismatch
- Why this is likely: The strongest signal points to assertion mismatch because the failure evidence is centered on 'Error: The order total must equal 2 x 1200 + 5 x 400 for this cart.' and the failing execution occurred in project 'local-api'.
- Alternative possibilities: network/API issue, browser-specific issue
- Key error lines: ['Error: The order total must equal 2 x 1200 + 5 x 400 for this cart.', '\x1b[2mexpect(\x1b[22m\x1b[31mreceived\x1b[39m\x1b[2m).\x1b[22mtoBe\x1b[2m(\x1b[22m\x1b[32mexpected\x1b[39m\x1b[2m) // Object.is equality\x1b[22m', 'Expected: \x1b[32m4400\x1b[39m', 'Received: \x1b[31m1600\x1b[39m', 'at <repo>\\tests\\local-shop\\api\\cart-checkout-api.spec.ts:152:89']
- Stack trace fragments: ['at <repo>\\tests\\local-shop\\api\\cart-checkout-api.spec.ts:152:89']
- Log fragments: ['[2026-12-21T15:44:17+00:00] Wrapper started', '[2026-12-21T15:44:17+00:00] Command: C:\\Program Files\\nodejs\\npx.CMD playwright test -c playwright.local.config.ts', '\x1b[2m[WebServer] \x1b[22m[local-shop] local-shop@1.0.0 listening on http://127.0.0.1:4300 (SEEDED FAULT ACTIVE: quantity-ignored-in-checkout-total (test-only variant))', '[local-shop] local-shop@1.0.0 at http://127.0.0.1:4300: SEEDED FAULT "quantity-ignored-in-checkout-total" (test-only variant)', 'Running 36 tests using 8 workers', 'ok 1 [local-api] › tests\\local-shop\\api\\cart-checkout-api.spec.ts:9:7 › Local shop cart and checkout API › adding a line prices it as unit price x quantity (111ms)']
- Attachment references: [{'path': '<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-98806--total-and-empties-the-cart-local-api\\error-context.md', 'exists': 'true', 'type': 'md'}, {'path': '<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-98806--total-and-empties-the-cart-local-api\\trace.zip', 'exists': 'true', 'type': 'zip'}]
- Artifact paths: ['<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-98806--total-and-empties-the-cart-local-api\\error-context.md', '<repo>\\test-results\\local-shop\\api-cart-checkout-api-Loca-98806--total-and-empties-the-cart-local-api\\trace.zip']
- Retry behavior: ['retry=0 status=failed']
- Likely test fix: ['Revalidate the expectation against current product behavior and test data.']
- Likely framework fix: []
- Likely environment/infra fix: []
- Likely product/app issue: ['Confirm whether the changed behavior is intentional or a regression.']
- Stabilization suggestion: []
### checkout page total amount equals sum of cart line totals [local-chromium]
- File: ui/cart-checkout-ui.spec.ts
- Retry index: 0
- Final status: unexpected
- Duration: 1751 ms
- Failure type: assertion mismatch, navigation/load issue, browser-specific issue
- Confidence: high
- Ownership: unclear/shared
- Likely root cause: assertion mismatch
- Why this is likely: The strongest signal points to assertion mismatch because the failure evidence is centered on 'Error: Checkout Total Amount must equal the sum of unit price x quantity.' and the failing execution occurred in project 'local-chromium'.
- Alternative possibilities: navigation/load issue, browser-specific issue
- Key error lines: ['Error: Checkout Total Amount must equal the sum of unit price x quantity.', '\x1b[2mexpect(\x1b[22m\x1b[31mreceived\x1b[39m\x1b[2m).\x1b[22mtoBe\x1b[2m(\x1b[22m\x1b[32mexpected\x1b[39m\x1b[2m) // Object.is equality\x1b[22m', 'Expected: \x1b[32m2800\x1b[39m', 'Received: \x1b[31m1150\x1b[39m', 'at <repo>\\tests\\local-shop\\ui\\cart-checkout-ui.spec.ts:54:121', 'at <repo>\\tests\\local-shop\\ui\\cart-checkout-ui.spec.ts:46:5']
- Stack trace fragments: ['at <repo>\\tests\\local-shop\\ui\\cart-checkout-ui.spec.ts:54:121', 'at <repo>\\tests\\local-shop\\ui\\cart-checkout-ui.spec.ts:46:5']
- Log fragments: ['[2026-12-21T15:44:17+00:00] Wrapper started', '[2026-12-21T15:44:17+00:00] Command: C:\\Program Files\\nodejs\\npx.CMD playwright test -c playwright.local.config.ts', '\x1b[2m[WebServer] \x1b[22m[local-shop] local-shop@1.0.0 listening on http://127.0.0.1:4300 (SEEDED FAULT ACTIVE: quantity-ignored-in-checkout-total (test-only variant))', '[local-shop] local-shop@1.0.0 at http://127.0.0.1:4300: SEEDED FAULT "quantity-ignored-in-checkout-total" (test-only variant)', 'Running 36 tests using 8 workers', 'ok 1 [local-api] › tests\\local-shop\\api\\cart-checkout-api.spec.ts:9:7 › Local shop cart and checkout API › adding a line prices it as unit price x quantity (111ms)']
- Attachment references: [{'path': '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--31aa0-als-sum-of-cart-line-totals-local-chromium\\test-failed-1.png', 'exists': 'true', 'type': 'png'}, {'path': '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--31aa0-als-sum-of-cart-line-totals-local-chromium\\error-context.md', 'exists': 'true', 'type': 'md'}, {'path': '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--31aa0-als-sum-of-cart-line-totals-local-chromium\\trace.zip', 'exists': 'true', 'type': 'zip'}]
- Artifact paths: ['<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--31aa0-als-sum-of-cart-line-totals-local-chromium\\test-failed-1.png', '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--31aa0-als-sum-of-cart-line-totals-local-chromium\\error-context.md', '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--31aa0-als-sum-of-cart-line-totals-local-chromium\\trace.zip']
- Retry behavior: ['retry=0 status=failed']
- Likely test fix: ['Revalidate the expectation against current product behavior and test data.']
- Likely framework fix: []
- Likely environment/infra fix: []
- Likely product/app issue: ['Confirm whether the changed behavior is intentional or a regression.']
- Stabilization suggestion: []
### placing an order shows a confirmation with the checkout total [local-chromium]
- File: ui/cart-checkout-ui.spec.ts
- Retry index: 0
- Final status: unexpected
- Duration: 855 ms
- Failure type: assertion mismatch, navigation/load issue, browser-specific issue
- Confidence: high
- Ownership: unclear/shared
- Likely root cause: assertion mismatch
- Why this is likely: The strongest signal points to assertion mismatch because the failure evidence is centered on 'Error: Checkout total must be 2 x 2200 + 1 x 750.' and the failing execution occurred in project 'local-chromium'.
- Alternative possibilities: navigation/load issue, browser-specific issue
- Key error lines: ['Error: Checkout total must be 2 x 2200 + 1 x 750.', '\x1b[2mexpect(\x1b[22m\x1b[31mreceived\x1b[39m\x1b[2m).\x1b[22mtoBe\x1b[2m(\x1b[22m\x1b[32mexpected\x1b[39m\x1b[2m) // Object.is equality\x1b[22m', 'Expected: \x1b[32m5150\x1b[39m', 'Received: \x1b[31m2950\x1b[39m', 'at <repo>\\tests\\local-shop\\ui\\cart-checkout-ui.spec.ts:89:73']
- Stack trace fragments: ['at <repo>\\tests\\local-shop\\ui\\cart-checkout-ui.spec.ts:89:73']
- Log fragments: ['[2026-12-21T15:44:17+00:00] Wrapper started', '[2026-12-21T15:44:17+00:00] Command: C:\\Program Files\\nodejs\\npx.CMD playwright test -c playwright.local.config.ts', '\x1b[2m[WebServer] \x1b[22m[local-shop] local-shop@1.0.0 listening on http://127.0.0.1:4300 (SEEDED FAULT ACTIVE: quantity-ignored-in-checkout-total (test-only variant))', '[local-shop] local-shop@1.0.0 at http://127.0.0.1:4300: SEEDED FAULT "quantity-ignored-in-checkout-total" (test-only variant)', 'Running 36 tests using 8 workers', 'ok 1 [local-api] › tests\\local-shop\\api\\cart-checkout-api.spec.ts:9:7 › Local shop cart and checkout API › adding a line prices it as unit price x quantity (111ms)']
- Attachment references: [{'path': '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--4658e-ion-with-the-checkout-total-local-chromium\\test-failed-1.png', 'exists': 'true', 'type': 'png'}, {'path': '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--4658e-ion-with-the-checkout-total-local-chromium\\error-context.md', 'exists': 'true', 'type': 'md'}, {'path': '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--4658e-ion-with-the-checkout-total-local-chromium\\trace.zip', 'exists': 'true', 'type': 'zip'}]
- Artifact paths: ['<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--4658e-ion-with-the-checkout-total-local-chromium\\test-failed-1.png', '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--4658e-ion-with-the-checkout-total-local-chromium\\error-context.md', '<repo>\\test-results\\local-shop\\ui-cart-checkout-ui-Local--4658e-ion-with-the-checkout-total-local-chromium\\trace.zip']
- Retry behavior: ['retry=0 status=failed']
- Likely test fix: ['Revalidate the expectation against current product behavior and test data.']
- Likely framework fix: []
- Likely environment/infra fix: []
- Likely product/app issue: ['Confirm whether the changed behavior is intentional or a regression.']
- Stabilization suggestion: []

## Flakiness Signals
- No flaky signals detected.

## Priority Fix Queue
- P2 Resolve assertion mismatch cluster
  Rationale: 1 tests are grouped under assertion mismatch:error: checkout total must equal the sum of unit price x quantity over all lines.
  Impact: Medium
  Ownership: test automation team
- P2 Resolve assertion mismatch cluster
  Rationale: 1 tests are grouped under assertion mismatch:error: the order total must equal 2 x 1200 + 5 x 400 for this cart..
  Impact: Medium
  Ownership: test automation team
- P2 Resolve assertion mismatch cluster
  Rationale: 1 tests are grouped under assertion mismatch:error: checkout total amount must equal the sum of unit price x quantity..
  Impact: Medium
  Ownership: test automation team
- P2 Resolve assertion mismatch cluster
  Rationale: 1 tests are grouped under assertion mismatch:error: checkout total must be 2 x 2200 + 1 x 750..
  Impact: Medium
  Ownership: test automation team
