"""Group points and tie-breaks shared by tournaments, reports and saved cups."""

from engine.catalogue import TEAM_NAMES
from engine.results import MatchResult


def init_results_table(names=TEAM_NAMES, fifa_style=True):
    """Create independent rows in the original draw order."""
    table = {}
    for name in names:
        stats = {"points": 0, "scored": 0, "conceded": 0, "diff": 0}
        if not fifa_style:
            stats.update({"snitches caught": 0, "total snitch catching time": 0})
        table[name] = stats
    return table


def _points(margin, fifa_style):
    if margin < 0:
        return 0
    if margin == 0:
        return 0.5 if fifa_style else 1
    if fifa_style:
        return 1

    # Canon awards only the highest bonus whose threshold was exceeded.
    for threshold, bonus in ((150, 5), (100, 3), (50, 1)):
        if margin > threshold:
            return 2 + bonus
    return 2


def update_standings(table, result: MatchResult, fifa_style):
    """Apply one completed group match, crediting a catch even in a loss."""
    if not fifa_style and result.snitch_catcher:
        catcher = table[result.snitch_catcher]
        catcher["snitches caught"] += 1
        catcher["total snitch catching time"] += result.duration

    for name, scored, conceded in (
        (result.team1, result.team1_score, result.team2_score),
        (result.team2, result.team2_score, result.team1_score),
    ):
        stats = table[name]
        margin = scored - conceded
        stats["scored"] += scored
        stats["conceded"] += conceded
        stats["diff"] += margin
        stats["points"] += _points(margin, fifa_style)


def ranked_names(table):
    """Keep draw order for teams tied on every ranking criterion."""
    def key(name):
        stats = table[name]
        return (
            -stats["points"],
            -stats.get("snitches caught", 0),
            stats.get("total snitch catching time", 0),
            -stats["diff"],
            -stats["scored"],
        )

    return sorted(table, key=key)
