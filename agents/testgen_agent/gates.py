"""Explicit opt-in gates for the live generation lane (model spend)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import List, Mapping, Optional, Tuple

SUPPORTED_PROVIDERS = ("openai",)
MAX_CALLS_LIMIT = 5
MAX_OUTPUT_TOKENS_LIMIT = 4000
MIN_OUTPUT_TOKENS = 256


@dataclass(frozen=True)
class LiveLaneConfig:
    provider: str
    model: str
    max_calls: int
    max_output_tokens: int


def _bounded_int(env: Mapping[str, str], name: str, low: int, high: int, problems: List[str]) -> Optional[int]:
    raw = (env.get(name) or "").strip()
    if not raw:
        problems.append(f"{name} is required (integer {low}..{high})")
        return None
    try:
        value = int(raw)
    except ValueError:
        problems.append(f"{name} must be an integer {low}..{high}")
        return None
    if not low <= value <= high:
        problems.append(f"{name} must be between {low} and {high}")
        return None
    return value


def resolve_live_config(env: Optional[Mapping[str, str]] = None, *, check_key: bool = True) -> Tuple[Optional[LiveLaneConfig], List[str]]:
    """Return (config, problems). config is None unless every gate passes.

    Gates: AI_TESTGEN_LIVE=1, a supported AI_TESTGEN_PROVIDER, an explicit AI_TESTGEN_MODEL
    (no default model), AI_TESTGEN_MAX_CALLS (1..5), AI_TESTGEN_MAX_OUTPUT_TOKENS (256..4000),
    not running in CI, and - only if all of that passes and check_key is true - the presence of
    the provider key. The key value is never read into a log or a return value.
    """
    env = os.environ if env is None else env
    problems: List[str] = []
    if (env.get("AI_TESTGEN_LIVE") or "").strip() != "1":
        problems.append("live lane disabled: set AI_TESTGEN_LIVE=1 to opt in to model spend")
        return None, problems
    if (env.get("CI") or "").strip().lower() in ("1", "true", "yes"):
        problems.append("live lane refuses to run in CI")
    provider = (env.get("AI_TESTGEN_PROVIDER") or "").strip().lower()
    if provider not in SUPPORTED_PROVIDERS:
        problems.append(f"AI_TESTGEN_PROVIDER must be one of {', '.join(SUPPORTED_PROVIDERS)}")
    model = (env.get("AI_TESTGEN_MODEL") or "").strip()
    if not model:
        problems.append("AI_TESTGEN_MODEL is required (no default model)")
    max_calls = _bounded_int(env, "AI_TESTGEN_MAX_CALLS", 1, MAX_CALLS_LIMIT, problems)
    max_tokens = _bounded_int(env, "AI_TESTGEN_MAX_OUTPUT_TOKENS", MIN_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS_LIMIT, problems)
    if problems:
        return None, problems
    if check_key and provider == "openai" and not (env.get("OPENAI_API_KEY") or "").strip():
        return None, ["OPENAI_API_KEY is not set"]
    return LiveLaneConfig(provider=provider, model=model, max_calls=int(max_calls), max_output_tokens=int(max_tokens)), []
