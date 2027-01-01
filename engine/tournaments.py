"""Step-by-step House Cup and World Cup simulation without terminal I/O."""

from engine.brackets import (
    ROUND_TITLES, build_ranked_pairs, build_split_bracket_pairs, get_bracket_order,
    knockout_winner, next_round_pairs, opening_pairs,
)
from engine.catalogue import COUNTRY_DATA, HOUSE_NAMES, TEAM_NAMES, country_rows
from engine.draws import (
    draw_replacements, draw_world_cup, get_team_allocation, load_countries_by_continent,
    pick_random_teams_by_continent,
)
from engine.models import create_random_team
from engine.results import MatchResult
from engine.schedule import (
    GROUP_SIZE, SCHEDULE_INDICES, Round, fixture_count, group_rounds, next_knockout_round,
)
from engine.simulation import simulate_match_detailed
from engine.standings import init_results_table, ranked_names, update_standings


def create_default_teams():
    teams = {}
    for name in TEAM_NAMES:
        teams[name] = create_random_team(name)
    return teams


class Tournament:
    """Teams enter in draw order. A single group finishes without playoffs."""

    def __init__(self, teams, fifa_style=True):
        if len(teams) not in (GROUP_SIZE, 16, 32, 64):
            raise ValueError("Expected 4, 16, 32 or 64 teams.")
        if any(name != team.name for name, team in teams.items()):
            raise ValueError("Team keys must match team names.")
        self.teams = dict(teams)
        self.fifa_style = fifa_style
        self.rounds = group_rounds(list(teams), fifa_style)
        self.champion = None
        self._index = 0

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

    @property
    def next_fixture_time_limit(self):
        return self.group_time_limit if self.stage == "groups" else None

    @property
    def total_fixtures(self):
        return fixture_count(len(self.teams), self.fifa_style)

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
        return simulate_match_detailed(self.teams[a], self.teams[b], self.next_fixture_time_limit)

    def record_result(self, result: MatchResult):
        """Apply an engine result once, in schedule order."""
        current = self.current_round
        if current is None or current.next_fixture != (result.team1, result.team2):
            raise ValueError("Result does not match the next scheduled fixture.")
        if current.standings is not None:
            update_standings(current.standings, result, self.fifa_style)
        current.results.append(result)
        if current.next_fixture is None:
            self._advance(current)

    def _advance(self, finished):
        """Move to a scheduled group, crown the champion or add one knockout round."""
        self._index += 1
        if self.current_round is not None:
            return
        if len(self.rounds) == 1:
            self.champion = ranked_names(finished.standings)[0]
        elif len(finished.fixtures) == 1:
            self.champion = knockout_winner(finished.results[0])
        else:
            self.rounds.append(next_knockout_round(self.rounds, self.fifa_style))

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
