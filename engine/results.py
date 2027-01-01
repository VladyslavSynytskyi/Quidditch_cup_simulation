"""Match data shared by the simulator and its user interfaces."""

from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional, Tuple, Union


@dataclass
class MatchStatistics:
    """One team's regular attacks and saves, with penalties counted separately."""

    attacks: int = 0
    goals: int = 0
    saves: int = 0
    penalties_awarded: int = 0
    penalties_scored: int = 0


@dataclass
class MatchEvent:
    """A playback step. Score is in fixture order, after the event.

    Team identifies the acting side, including the shooting side for both
    penalty outcomes. Neutral events have no team. Preserve list order when
    multiple events happen in the same minute.
    """

    minute: int
    type: str
    team: Optional[str]
    points: int
    score: Tuple[int, int]
    description: str
    details: Dict[str, Union[str, int]] = field(default_factory=dict)


@dataclass
class MatchResult:
    team1: str
    team2: str
    team1_score: int
    team2_score: int
    snitch_catcher: Optional[str]
    duration: int
    team1_stats: MatchStatistics
    team2_stats: MatchStatistics
    random_factors: List[str]
    events: List[MatchEvent]

    def to_dict(self):
        """Return a JSON-serializable snapshot, including nested events and stats."""
        return asdict(self)
