"""Play a match in the terminal or display a previously recorded result."""

from engine.results import MatchResult
from engine.simulation import simulate_match_detailed


def print_match_result(result: MatchResult) -> None:
    """Display an existing result without simulating another match."""
    print("\n--- Random Factors Applied ---")
    for factor in result.random_factors:
        print(factor)

    print("\n--- Match Result ---")
    print(f"{result.team1}: {result.team1_score} - {result.team2}: {result.team2_score}")
    if result.snitch_catcher is None:
        print(result.events[-1].description)
    else:
        print(f"Snitch caught by: {result.snitch_catcher}")
    print(f"Total match time: {result.duration} minutes")

    teams = [(result.team1, result.team1_stats), (result.team2, result.team2_stats)]
    print("\n--- Match Statistics ---")
    for name, stats in teams:
        print(f"{name}: {stats.attacks} attacks, {stats.goals} goals, {stats.attacks - stats.goals} misses")

    print("\n--- Penalty Statistics ---")
    for name, stats in teams:
        print(f"{name}: {stats.penalties_awarded} awarded, {stats.penalties_scored} scored")

    print("\n--- Match Highlights ---")
    for event in result.events:
        if event.type != "time_limit":
            print(f"{event.minute}': {event.description}")


def simulate_match(team1, team2, time_limit=None):
    """Play one fresh match and return the four values used by tournaments."""
    result = simulate_match_detailed(team1, team2, time_limit)
    print_match_result(result)
    return result.team1_score, result.team2_score, result.snitch_catcher, result.duration
