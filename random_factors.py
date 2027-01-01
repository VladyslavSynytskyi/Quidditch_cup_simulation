"""Compatibility imports for callers of the original random factors module."""

from engine.random_factors import (
    WEATHER_OPTIONS,
    apply_all_factors,
    apply_bludger_calmness,
    apply_coach_strategy,
    apply_crowd_support,
    apply_faulty_brooms,
    apply_injuries,
    apply_referee_bias,
    apply_weather,
    apply_weather_timeouts,
)

__all__ = [
    "WEATHER_OPTIONS",
    "apply_all_factors",
    "apply_bludger_calmness",
    "apply_coach_strategy",
    "apply_crowd_support",
    "apply_faulty_brooms",
    "apply_injuries",
    "apply_referee_bias",
    "apply_weather",
    "apply_weather_timeouts",
]
