"""Compatibility imports for callers of the original simulation module.

New interfaces can import engine.simulation directly to avoid loading the CLI.
"""

from cli.matches import simulate_match
from engine.simulation import (
    get_attack_value,
    get_defense_value,
    get_seeker_skill,
    simulate_match_detailed,
)

__all__ = [
    "get_attack_value",
    "get_defense_value",
    "get_seeker_skill",
    "simulate_match",
    "simulate_match_detailed",
]
