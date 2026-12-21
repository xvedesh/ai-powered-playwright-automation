"""Regression tests for the rule-based scoring engine (stdlib unittest, offline)."""

import unittest

from agents.failure_agent.analyzers.scoring_engine import ScoringEngine
from agents.failure_agent.models.run_models import CollectedResult, CollectedTestCase

# Error message shape produced by Playwright 1.59 for expect(received).toBe(expected) with a
# custom message, including the ANSI colour codes the JSON reporter keeps.
VALUE_MISMATCH = (
    "Error: Checkout total must equal the sum of unit price x quantity over all lines.\n\n"
    "\x1b[2mexpect(\x1b[22m\x1b[31mreceived\x1b[39m\x1b[2m).\x1b[22mtoBe\x1b[2m(\x1b[22m\x1b[32mexpected\x1b[39m\x1b[2m) // Object.is equality\x1b[22m\n\n"
    "Expected: \x1b[32m3550\x1b[39m\nReceived: \x1b[31m1900\x1b[39m\n"
)
LOCATOR_MISSING = (
    "Error: expect(locator).toBeVisible() failed\n\nLocator: getByText('Rs. 3550')\n"
    "Expected: visible\nTimeout: 5000ms\nError: element(s) not found\n"
)


def _case(message: str, project: str = "local-api", file_path: str = "api/cart-checkout-api.spec.ts") -> CollectedTestCase:
    result = CollectedResult(
        retry=0,
        status="failed",
        duration_ms=100,
        worker_index=0,
        start_time=None,
        error_message=message,
        error_stack="at tests/local-shop/api/cart-checkout-api.spec.ts:131:105",
    )
    return CollectedTestCase(
        framework="playwright",
        title="checkout summary total equals sum of unit price x quantity",
        file_path=file_path,
        project_name=project,
        project_id=project,
        status="unexpected",
        expected_status="passed",
        ok=False,
        timeout_ms=30000,
        line=1,
        column=1,
        results=[result],
    )


class ScoringEngineTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = ScoringEngine()

    def _primary(self, case: CollectedTestCase, extra_text: str = "") -> str:
        text = "\n".join(filter(None, [case.final_result.error_message, case.final_result.error_stack, extra_text]))
        scores = self.engine.score(case, text)
        return max(scores.items(), key=lambda item: item[1])[0]

    def test_value_mismatch_in_api_project_is_an_assertion_mismatch(self) -> None:
        # Before the fix this was ranked "network/API issue" because of "api" in the project
        # name and "/api/" in surrounding log text.
        log = "Running: npx playwright test\nPOST /api/cart/items\n[local-api] ok"
        self.assertEqual(self._primary(_case(VALUE_MISMATCH), extra_text=log), "assertion mismatch")

    def test_missing_element_is_a_locator_issue(self) -> None:
        self.assertEqual(self._primary(_case(LOCATOR_MISSING, project="local-chromium", file_path="ui/x.spec.ts")), "locator issue")

    def test_plain_connection_error_is_not_upgraded_to_assertion(self) -> None:
        message = "Error: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:4300"
        self.assertNotEqual(self._primary(_case(message)), "assertion mismatch")


if __name__ == "__main__":
    unittest.main()
