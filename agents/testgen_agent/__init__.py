"""Opt-in live lane: ask a model to propose a Playwright test for a requirement.

Never runs by default, never in CI, never executes what it generates. Every generated
candidate must go through the verifier (npm run verify:ai-test -- <file>).
"""
