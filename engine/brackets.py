"""World Cup qualification, seeding and knockout results in fixture order."""

from engine.results import MatchResult
from engine.standings import ranked_names


ROUND_TITLES = {16: "Round of 32", 8: "Round of 16", 4: "Quarterfinals",
                2: "Semifinals", 1: "Finals"}


def qualifiers_per_group(fifa_style):
    return 2 if fifa_style else 1


def opening_pairs(group_tables, fifa_style):
    """Seed the first knockout round from completed tables in draw order."""
    places = qualifiers_per_group(fifa_style)
    winners = {}
    runners_up = []
    for table in group_tables:
        winner, *others = ranked_names(table)[:places]
        winners[winner] = table[winner]
        runners_up.extend(others)
    if fifa_style:
        return build_split_bracket_pairs(list(winners), runners_up)

    # Keep group order for winners tied on every Canon ranking criterion.
    return build_ranked_pairs(winners)


def build_split_bracket_pairs(group_winners, group_runners_up):
    """Cross adjacent groups, placing their two fixtures in opposite halves."""
    n = len(group_winners)
    pairs = []
    for i in range(0, n, 2):
        pairs.append((group_winners[i], group_runners_up[i + 1]))
    for i in range(1, n, 2):
        pairs.append((group_winners[i], group_runners_up[i - 1]))
    return pairs


def get_bracket_order(n):
    """Return the zero-based seed order for the higher seeds in n fixtures."""
    if n < 1 or n & (n - 1):
        raise ValueError("Bracket size must be a positive power of two.")
    if n == 1:
        return [0]
    order = []
    for seed in get_bracket_order(n // 2):
        order.extend((seed, n - 1 - seed))
    return order


def build_ranked_pairs(group_winners_points):
    """Pair opposite ends of the Canon ranking in bracket order."""
    seeds = ranked_names(group_winners_points)
    return [(seeds[i], seeds[-1 - i]) for i in get_bracket_order(len(seeds) // 2)]


def knockout_winner(result: MatchResult):
    """Use the Snitch catcher only to decide a tied score."""
    if result.team1_score == result.team2_score:
        return result.snitch_catcher
    return result.team1 if result.team1_score > result.team2_score else result.team2


def next_round_pairs(results):
    """Adjacent winners meet without reseeding after the opening round."""
    winners = [knockout_winner(result) for result in results]
    return list(zip(winners[::2], winners[1::2]))
