"""Compatibility imports for the original interactive tournament API."""

from cli.matches import simulate_match
from cli.tournaments import (
    cannon_group,
    display_bracket,
    display_groups,
    display_teams,
    print_results_table,
    print_schedule,
    round_robin_group,
    run_tournament,
    tournament_4_teams,
)
from engine.tournaments import (
    SCHEDULE_INDICES,
    TEAM_NAMES,
    Tournament,
    build_ranked_pairs,
    build_split_bracket_pairs,
    create_default_teams,
    get_bracket_order,
    get_team_allocation,
    init_results_table,
    load_countries_by_continent,
    pick_random_teams_by_continent,
)
