"""Schedule penalty checks and resolve shots after regular play."""

import random
from typing import Mapping

from engine.match_state import MatchState
from engine.models import Team


def _choose_sides(state: MatchState):
    """Draw once, giving the favored team the first 75% of the range."""
    favored = state.favored_team
    if favored is None:
        return state.teams if random.random() < 0.5 else state.teams[::-1]

    first, second = state.teams
    other = second if favored is first else first
    return (favored, other) if random.random() < 0.75 else (other, favored)


def _take_penalty(state: MatchState, boosts: Mapping[Team, int]) -> None:
    shooting, defending = _choose_sides(state)
    chasers = [player for player in shooting.players if player.role == "Chaser"]
    if not chasers:
        raise ValueError("No chasers?!")

    # Rank before capping so a boost cannot turn distinct skills into a tie.
    chaser = max(chasers, key=lambda player: player.skill + boosts[shooting])
    keeper = next(player for player in defending.players if player.role == "Keeper")
    chaser_skill = min(10, chaser.skill + boosts[shooting])
    keeper_skill = min(10, keeper.skill + boosts[defending])
    roll = random.randint(1, int(chaser_skill + keeper_skill))
    state.record_penalty(shooting, chaser, keeper, scored=roll <= chaser_skill)


class PenaltySchedule:
    """Check every 1–10 attacks, rescheduling whether or not a shot was awarded."""

    def __init__(self):
        self._next_check = random.randint(1, 10)

    def after_attack(self, state: MatchState, boosts: Mapping[Team, int]) -> None:
        if state.attack_number != self._next_check:
            return
        if random.random() < 0.20:
            _take_penalty(state, boosts)
        self._next_check += random.randint(1, 10)
