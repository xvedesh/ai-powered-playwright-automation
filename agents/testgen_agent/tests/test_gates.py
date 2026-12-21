import contextlib
import io
import unittest
from unittest import mock

from agents.testgen_agent import cli
from agents.testgen_agent.gates import resolve_live_config
from agents.testgen_agent.prompt import build_prompt

LIVE = {
    "AI_TESTGEN_LIVE": "1",
    "AI_TESTGEN_PROVIDER": "openai",
    "AI_TESTGEN_MODEL": "example-model-id",
    "AI_TESTGEN_MAX_CALLS": "2",
    "AI_TESTGEN_MAX_OUTPUT_TOKENS": "1500",
}


class GateTest(unittest.TestCase):
    def test_disabled_by_default(self):
        config, problems = resolve_live_config({})
        self.assertIsNone(config)
        self.assertIn("AI_TESTGEN_LIVE=1", problems[0])

    def test_every_bound_is_required(self):
        for name in ("AI_TESTGEN_PROVIDER", "AI_TESTGEN_MODEL", "AI_TESTGEN_MAX_CALLS", "AI_TESTGEN_MAX_OUTPUT_TOKENS"):
            env = {key: value for key, value in LIVE.items() if key != name}
            env["OPENAI_API_KEY"] = "placeholder"
            config, problems = resolve_live_config(env)
            self.assertIsNone(config, name)
            self.assertTrue(any(name in problem for problem in problems), problems)

    def test_bounds_are_enforced(self):
        for name, value in (("AI_TESTGEN_MAX_CALLS", "6"), ("AI_TESTGEN_MAX_CALLS", "0"), ("AI_TESTGEN_MAX_OUTPUT_TOKENS", "99999"), ("AI_TESTGEN_MAX_CALLS", "two")):
            config, _ = resolve_live_config({**LIVE, name: value, "OPENAI_API_KEY": "placeholder"})
            self.assertIsNone(config, f"{name}={value}")

    def test_refuses_in_ci(self):
        config, problems = resolve_live_config({**LIVE, "CI": "true", "OPENAI_API_KEY": "placeholder"})
        self.assertIsNone(config)
        self.assertIn("live lane refuses to run in CI", problems)

    def test_missing_key_blocks_and_key_value_is_never_returned(self):
        config, problems = resolve_live_config(dict(LIVE))
        self.assertIsNone(config)
        self.assertEqual(problems, ["OPENAI_API_KEY is not set"])
        config, problems = resolve_live_config({**LIVE, "OPENAI_API_KEY": "placeholder-value"})
        self.assertIsNotNone(config)
        self.assertNotIn("placeholder-value", repr(config))

    def test_prompt_carries_the_invariant_and_the_safety_rules(self):
        system, user, digest = build_prompt(cli.REPO_ROOT, cli.DEFAULT_REQUIREMENT)
        self.assertIn("INV-CHECKOUT-TOTAL", user)
        self.assertIn("No page.route", system)
        self.assertEqual(len(digest), 64)
        self.assertEqual(digest, build_prompt(cli.REPO_ROOT, cli.DEFAULT_REQUIREMENT)[2])

    def test_dry_run_makes_no_call_and_reads_no_key(self):
        out = io.StringIO()
        with mock.patch.dict("os.environ", {"OPENAI_API_KEY": "must-not-appear"}, clear=True), mock.patch.object(cli, "_generate") as generate:
            with contextlib.redirect_stdout(out):
                code = cli.main(["--dry-run"])
        self.assertEqual(code, 0)
        generate.assert_not_called()
        self.assertNotIn("must-not-appear", out.getvalue())
        self.assertIn("no model is called", out.getvalue())

    def test_live_run_without_gates_exits_3_without_calling(self):
        err = io.StringIO()
        with mock.patch.dict("os.environ", {}, clear=True), mock.patch.object(cli, "_generate") as generate:
            with contextlib.redirect_stderr(err):
                code = cli.main([])
        self.assertEqual(code, 3)
        generate.assert_not_called()
        self.assertIn("awaiting Slava's approval for model spend", err.getvalue())


if __name__ == "__main__":
    unittest.main()
