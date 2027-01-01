"""Strategic timeout checks, caller selection and temporary skill boosts."""

import random

from engine.attacks import AttackBoost
from engine.match_state import MatchState


def _choose_caller(state: MatchState):
    first_score, second_score = state.score
    if first_score == second_score:
        return random.choice((state.teams, state.teams[::-1]))

    trailing, leading = state.teams if first_score < second_score else state.teams[::-1]
    if random.random() < 0.75:
        return trailing, leading
    return leading, trailing


def _record_timeout(state: MatchState, caller: AttackBoost, opponent: AttackBoost, minutes: int):
    state.minute += minutes
    state.record(
        "strategic_timeout", caller.team,
        f"Strategic timeout! {caller.team.name} calls it. "
        f"Boosts: {caller.team.name} (+{caller.amount} for {caller.duration} attacks), "
        f"{opponent.team.name} (+{opponent.amount} for {opponent.duration} attacks). "
        f"Play resumed after {minutes} min.",
        duration=minutes, calling_boost=caller.amount, calling_attacks=caller.duration,
        opponent_boost=opponent.amount, opponent_attacks=opponent.duration,
    )


class StrategicTimeouts:
    """Track one match's next check, break duration limit and boosts."""

    def __init__(self, time_limit):
        # Even timed matches draw an initial check to preserve the random sequence.
        self._next_check = random.randint(10, 20)
        self._enabled = not time_limit
        self._max_minutes = 15
        self.boosts = ()

    def after_attack(self, state: MatchState) -> None:
        if not self._enabled or state.attack_number != self._next_check:
            return
        if random.random() < 0.20:
            self._take_timeout(state)
        self._next_check += random.randint(10, 20)

    def _take_timeout(self, state: MatchState) -> None:
        caller, opponent = _choose_caller(state)
        # Checks are at least 10 attacks apart. Both previous boosts have
        # expired by the time the new ones take effect on the next attack.
        calling_boost = AttackBoost(caller, 2, state.attack_number, random.randint(5, 10))
        other_boost = AttackBoost(opponent, 1, state.attack_number, random.randint(5, 10))
        self.boosts = (calling_boost, other_boost)
        minutes = random.randint(5, self._max_minutes)
        self._max_minutes = min(600, self._max_minutes * 2)
        _record_timeout(state, calling_boost, other_boost, minutes)
