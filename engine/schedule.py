"""Build the group schedule and each knockout round in playing order."""

from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional, Tuple

from engine.brackets import (
    ROUND_TITLES, knockout_winner, next_round_pairs, opening_pairs, qualifiers_per_group,
)
from engine.results import MatchResult
from engine.standings import init_results_table, ranked_names


GROUP_SIZE = 4
# Predefined round-robin schedule for 4 teams (indices)
SCHEDULE_INDICES = [
    (0, 1),
    (2, 3),
    (3, 1),
    (0, 2),
    (2, 1),
    (0, 3),
]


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


def group_rounds(names, fifa_style):
    """Schedule each group in draw order, including a standalone House Cup."""
    rounds = []
    for start in range(0, len(names), GROUP_SIZE):
        group = names[start:start + GROUP_SIZE]
        fixtures = [(group[a], group[b]) for a, b in SCHEDULE_INDICES]
        title = "House Cup" if len(names) == GROUP_SIZE else f"Group {len(rounds) + 1}"
        rounds.append(Round(title, fixtures, init_results_table(group, fifa_style)))
    return rounds


def next_knockout_round(rounds, fifa_style):
    """Build the next fixtures once the last scheduled round has finished."""
    last = rounds[-1]
    if last.standings is not None:
        pairs = opening_pairs([group.standings for group in rounds], fifa_style)
    else:
        pairs = next_round_pairs(last.results)
    return Round(ROUND_TITLES[len(pairs)], pairs)


def fixture_count(team_count, fifa_style):
    """Include future knockout matches even before the field is known."""
    groups = team_count // GROUP_SIZE
    if groups == 1:
        return len(SCHEDULE_INDICES)
    qualifiers = groups * qualifiers_per_group(fifa_style)
    return groups * len(SCHEDULE_INDICES) + qualifiers - 1
