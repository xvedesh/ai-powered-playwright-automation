import unittest
from pathlib import Path

from agents.testgen_agent.prompt import HELD_OUT_TERMS, build_prompt, generator_visible

REPO_ROOT = Path(__file__).resolve().parents[3]
REQUIREMENT = REPO_ROOT / "ai-verification" / "requirements" / "REQ-CHECKOUT-TOTAL-001.json"


class PromptTest(unittest.TestCase):
    def test_prompt_holds_out_the_harness_endpoints_and_the_seeded_regression(self):
        # Review finding: the prompt used to include CONTRACT.md's /__fixture/health section, so a
        # generated test could ask the server whether it was the seeded build.
        system, user, digest = build_prompt(REPO_ROOT, REQUIREMENT)
        text = (system + user).lower()
        for term in HELD_OUT_TERMS:
            self.assertNotIn(term, text)
        self.assertIn("INV-CHECKOUT-TOTAL", user)
        self.assertIn("Pricing rule", user)
        self.assertEqual(len(digest), 64)

    def test_generator_visible_cuts_at_the_first_marker(self):
        text = "public\n<!-- verifier-only: x -->\nheld out\n<!-- harness-only: y -->\nmore"
        self.assertEqual(generator_visible(text), "public\n")
        self.assertEqual(generator_visible("no marker"), "no marker\n")

    def test_leaking_text_is_refused(self):
        import agents.testgen_agent.prompt as prompt

        original = prompt.SYSTEM_PROMPT
        try:
            prompt.SYSTEM_PROMPT = original + "\nGET /__fixture/health tells you the variant."
            with self.assertRaises(ValueError):
                prompt.build_prompt(REPO_ROOT, REQUIREMENT)
        finally:
            prompt.SYSTEM_PROMPT = original


if __name__ == "__main__":
    unittest.main()
