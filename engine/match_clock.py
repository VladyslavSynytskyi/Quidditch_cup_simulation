"""Clock and match decisions that precede each attack."""

import random
from typing import Optional, Tuple

from engine.match_state import MatchState


_WEATHER_BREAKS = {
    "Cloudy": (0.05, "Fan interference timeout"),
    "Sunny": (0.20, "Water break"),
    "Rainy": (0.10, "Lightning risk timeout"),
}


def advance_clock(state: MatchState, time_limit: Optional[int]) -> bool:
    """Allow play at the limit. Only a step past it ends the match."""
    state.minute += random.randint(*state.conditions.step_range)
    if time_limit and state.minute > time_limit:
        state.minute = time_limit
        state.record("time_limit", None, "Snitch was not caught (time ran out).")
        return False
    return True


def try_snitch_catch(state: MatchState, seeker_skills: Tuple[int, int]) -> bool:
    """Roll for a catch, then choose the Seeker in proportion to skill."""
    first_skill, second_skill = seeker_skills
    total = first_skill + second_skill
    if total <= 0 or random.random() >= total * 0.001:
        return False

    first, second = state.teams
    winner = first if random.randint(1, total) <= first_skill else second
    state.record_catch(winner)
    return True


def _scheduled_break(state: MatchState, time_limit: Optional[int]) -> Optional[dict]:
    weather = state.conditions.weather_break
    if not weather or state.attack_number <= 0:
        return None
    interval = weather["per_attacks"]
    if not interval or state.attack_number % interval:
        return None
    if time_limit is None or state.minute + weather["length"] < time_limit:
        return weather
    return None


def maybe_take_weather_break(state: MatchState, time_limit: Optional[int]) -> None:
    """Only draw for a scheduled break if there is time to resume play."""
    weather = _scheduled_break(state, time_limit)
    if weather is None or weather["condition"] not in _WEATHER_BREAKS:
        return

    condition = weather["condition"]
    probability, label = _WEATHER_BREAKS[condition]
    if random.random() < probability:
        duration = weather["length"]
        state.minute += duration
        state.record("weather_timeout", None, f"{label} for {duration} min ({condition}).",
                     weather=condition, duration=duration)
