"""Private rosters, live scores and the ordered recording of one match."""

import copy
from dataclasses import dataclass
from typing import List, Optional, Tuple

from engine.random_factors import apply_all_factors
from engine.results import MatchEvent, MatchResult, MatchStatistics


@dataclass(frozen=True)
class MatchConditions:
    descriptions: List[str]
    referee_bias: Optional[str]
    step_range: Tuple[int, int]
    weather_break: Optional[dict]


def _apply_conditions(team1, team2):
    """Combine all skill changes before clamping each player's final skill."""
    players = team1.players + team2.players
    base = {id(player): player.skill for player in players}
    deltas, descriptions, bias, steps, timeouts = apply_all_factors(team1, team2)
    for player in players:
        skill = base[id(player)] + sum(deltas[id(player)])
        player.skill = max(1, min(10, skill))
    weather_break = next((item for item in timeouts if "per_attacks" in item), None)
    return MatchConditions(descriptions, bias, steps, weather_break)


class MatchState:
    """Keep live data on the copied teams and export scores in fixture order."""

    def __init__(self, team1, team2):
        self.teams = (copy.deepcopy(team1), copy.deepcopy(team2))
        self.conditions = _apply_conditions(*self.teams)
        self.minute = 0
        self.attack_number = 0
        self._stats = {team: MatchStatistics() for team in self.teams}
        self._scores = {team: 0 for team in self.teams}
        self.snitch_catcher = None
        self.events = []

    @property
    def favored_team(self):
        """Resolve referee bias against the match copies for attacks and penalties."""
        bias = self.conditions.referee_bias
        if not bias:
            return None
        first, second = self.teams
        return first if first.name == bias else second

    @property
    def score(self):
        first, second = self.teams
        return self._scores[first], self._scores[second]

    def record(self, event_type, team, description, points=0, **details):
        """Snapshot the score after the play, including same-minute events."""
        if points:
            self._scores[team] += points
        score = self.score
        if event_type in ("goal", "penalty_scored"):
            first, second = score
            description += f" ({first}-{second})"
        self.events.append(MatchEvent(
            minute=self.minute, type=event_type, team=team.name if team is not None else None,
            points=points, score=score, description=description, details=details,
        ))

    def record_catch(self, team):
        self.snitch_catcher = team.name
        self.record("snitch_caught", team, f"{team.name}'s Seeker catches the Snitch! (+150 points)",
                    points=150)

    def record_attack(self, attacking, defending, scored):
        self._stats[attacking].attacks += 1
        if scored:
            self._stats[attacking].goals += 1
            self.record("goal", attacking, f"{attacking.name} scores a goal!", points=10)
        else:
            self._stats[defending].saves += 1
            self.record("save", defending, f"{defending.name} makes a big save!")

    def record_penalty(self, team, chaser, keeper, scored):
        self._stats[team].penalties_awarded += 1
        prefix = f"Penalty for {team.name}! {chaser.name} vs {keeper.name}: "
        if scored:
            self._stats[team].penalties_scored += 1
            self.record("penalty_scored", team, prefix + "GOAL!", points=10,
                        chaser=chaser.name, keeper=keeper.name)
        else:
            self.record("penalty_saved", team, prefix + f"SAVED by {keeper.name}!",
                        chaser=chaser.name, keeper=keeper.name)

    def result(self) -> MatchResult:
        first, second = self.teams
        first_score, second_score = self.score
        return MatchResult(
            team1=first.name, team2=second.name,
            team1_score=first_score, team2_score=second_score,
            snitch_catcher=self.snitch_catcher, duration=self.minute,
            team1_stats=self._stats[first], team2_stats=self._stats[second],
            random_factors=self.conditions.descriptions, events=self.events,
        )
