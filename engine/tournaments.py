"""Step-by-step House Cup and World Cup simulation without terminal I/O."""

from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional, Tuple

from engine.catalogue import COUNTRY_DATA, HOUSE_NAMES, TEAM_NAMES, country_rows
from engine.draws import (
    draw_replacements, draw_world_cup, get_team_allocation, load_countries_by_continent,
    pick_random_teams_by_continent,
)
from engine.models import create_random_team
from engine.results import MatchResult
from engine.simulation import simulate_match_detailed
from engine.standings import init_results_table, ranked_names, update_standings


# Predefined round-robin schedule for 4 teams (indices)
SCHEDULE_INDICES = [
    (0, 1),
    (2, 3),
    (3, 1),
    (0, 2),
    (2, 1),
    (0, 3),
]


def create_default_teams():
    teams = {}
    for name in TEAM_NAMES:
        teams[name] = create_random_team(name)
    return teams


def build_split_bracket_pairs(group_winners, group_runners_up):
    n = len(group_winners)
    pairs = []
    for i in range(0, n, 2):
        pairs.append((group_winners[i], group_runners_up[i+1]))
    for i in range(1, n, 2):
        pairs.append((group_winners[i], group_runners_up[i-1]))
    return pairs


def get_bracket_order(n):
    if n < 1 or n & (n - 1):
        raise ValueError("Bracket size must be a positive power of two.")
    if n == 1:
        return [0]
    prev = get_bracket_order(n // 2)
    order = []
    for x in prev:
        order.append(x)
        order.append(n - 1 - x)
    return order


def build_ranked_pairs(group_winners_points):
    seeds = ranked_names(group_winners_points)
    return [(seeds[i], seeds[-1 - i]) for i in get_bracket_order(len(seeds) // 2)]


def knockout_winner(result):
    if result.team1_score == result.team2_score:
        return result.snitch_catcher
    return result.team1 if result.team1_score > result.team2_score else result.team2


ROUND_TITLES = {16: "Round of 32", 8: "Round of 16", 4: "Quarterfinals",
                2: "Semifinals", 1: "Finals"}


@dataclass
class Round:
    """One group's schedule or one knockout round, in playing order."""

    title: str
    fixtures: List[Tuple[str, str]]
    standings: Optional[Dict[str, dict]] = None
    results: List[MatchResult] = field(default_factory=list)

    @property
    def next_fixture(self):
        if len(self.results) < len(self.fixtures):
            return self.fixtures[len(self.results)]
        return None

    def to_dict(self):
        data = asdict(self)
        if self.standings is not None:
            data["ranking"] = ranked_names(self.standings)
        else:
            data["winners"] = [knockout_winner(result) for result in self.results]
        return data


class Tournament:
    """Teams enter in draw order. A single group finishes without playoffs."""

    def __init__(self, teams, fifa_style=True):
        if len(teams) not in (4, 16, 32, 64):
            raise ValueError("Expected 4, 16, 32 or 64 teams.")
        if any(name != team.name for name, team in teams.items()):
            raise ValueError("Team keys must match team names.")
        self.teams = dict(teams)
        self.fifa_style = fifa_style
        self.rounds = []
        self.champion = None
        self._index = 0
        names = list(teams)
        for start in range(0, len(names), 4):
            group = names[start:start + 4]
            fixtures = [(group[a], group[b]) for a, b in SCHEDULE_INDICES]
            title = "House Cup" if len(names) == 4 else f"Group {start // 4 + 1}"
            self.rounds.append(Round(title, fixtures, init_results_table(group, fifa_style)))

    @classmethod
    def house_cup(cls):
        return cls(create_default_teams())

    @classmethod
    def world_cup(cls, num_teams, fifa_style=True):
        names = draw_world_cup(num_teams)
        return cls({name: create_random_team(name) for name in names}, fifa_style)

    @property
    def current_round(self):
        return self.rounds[self._index] if self._index < len(self.rounds) else None

    @property
    def stage(self):
        if self.current_round is None:
            return "complete"
        return "groups" if self.current_round.standings is not None else "knockout"

    @property
    def next_fixture(self):
        return self.current_round.next_fixture if self.current_round else None

    @property
    def group_time_limit(self):
        return None if self.fifa_style else 240

    def simulate_next(self) -> MatchResult:
        """Play exactly one fixture, scheduling the next round when necessary."""
        result = self.generate_next_result()
        self.record_result(result)
        return result

    def generate_next_result(self) -> MatchResult:
        """Simulate a fixture without advancing the table during playback."""
        current = self.current_round
        if current is None:
            raise RuntimeError("Tournament is already complete.")
        a, b = current.next_fixture
        limit = self.group_time_limit if self.stage == "groups" else None
        return simulate_match_detailed(self.teams[a], self.teams[b], limit)

    def record_result(self, result: MatchResult):
        """Apply an engine result once, in schedule order."""
        current = self.current_round
        if current is None or current.next_fixture != (result.team1, result.team2):
            raise ValueError("Result does not match the next scheduled fixture.")
        if current.standings is not None:
            update_standings(current.standings, result, self.fifa_style)
        current.results.append(result)
        if current.next_fixture is None:
            self._index += 1
            if self._index == len(self.rounds):
                self._advance(current)

    def _advance(self, finished):
        if finished.standings is not None:
            rankings = [ranked_names(group.standings) for group in self.rounds]
            if len(rankings) == 1:
                self.champion = rankings[0][0]
                return
            if self.fifa_style:
                pairs = build_split_bracket_pairs([r[0] for r in rankings], [r[1] for r in rankings])
            else:
                winners = {r[0]: group.standings[r[0]] for group, r in zip(self.rounds, rankings)}
                pairs = build_ranked_pairs(winners)
        else:
            winners = [knockout_winner(result) for result in finished.results]
            if len(winners) == 1:
                self.champion = winners[0]
                return
            pairs = list(zip(winners[::2], winners[1::2]))
        self.rounds.append(Round(ROUND_TITLES[len(pairs)], pairs))

    def simulate_round(self):
        """Finish the current group or knockout round, leaving the next one untouched."""
        current = self.current_round
        while current is not None and current is self.current_round:
            self.simulate_next()

    def simulate_group_stage(self):
        while self.stage == "groups":
            self.simulate_round()

    def simulate_remaining(self):
        while self.current_round is not None:
            self.simulate_round()
        return self.champion

    def to_dict(self):
        """Return a JSON-ready copy of the draw, scores, standings and match replays."""
        return {
            "teams": {name: team.to_dict() for name, team in self.teams.items()},
            "fifa_style": self.fifa_style,
            "stage": self.stage,
            "current_round": self._index if self.current_round else None,
            "next_fixture": self.next_fixture,
            "rounds": [r.to_dict() for r in self.rounds],
            "champion": self.champion,
        }
