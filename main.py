from cli.matches import select_match_teams, simulate_match
from cli.team_files import load_teams, save_teams
from cli.teams import add_player, create_team, list_teams, view_team
from cli.tournaments import (
    run_tournament, select_group_rules, select_tournament_size, tournament_4_teams,
)

# Preserve the original player and roster imports for callers of main.
from engine.models import Player as Player, Team as Team, create_random_team as create_random_team


def _play_match(teams):
    opponents = select_match_teams(teams)
    if opponents is not None:
        simulate_match(*opponents)


def _play_tournament():
    size = select_tournament_size()
    if size is None:
        return
    if size == 4:
        tournament_4_teams()
        return
    standard = select_group_rules()
    if standard is not None:
        run_tournament(size, standard)


# Each command receives the active teams. Only loading returns a replacement.
_MENU = {
    "1": ("Create a new team", create_team),
    "2": ("Add player to a team", add_player),
    "3": ("View team info", view_team),
    "4": ("List all teams", list_teams),
    "5": ("Create a random team", lambda teams: create_team(teams, random_roster=True)),
    "6": ("Save teams to file", save_teams),
    "7": ("Load teams from file", lambda teams: load_teams(current=teams)),
    "8": ("Simulate a match", _play_match),
    "9": ("Play a tournament", lambda _: _play_tournament()),
}


def print_menu():
    print("\n=== Quidditch Simulation CLI ===")
    for key, (label, _) in _MENU.items():
        print(f"{key}. {label}")
    print("0. Exit")


def main():
    print("Unofficial, non-commercial fan project. No affiliation with or endorsement by Warner Bros. or J.K. Rowling.")
    teams = {}

    while True:
        print_menu()
        choice = input("Choose an option: ").strip()

        if choice == "0":
            print("Goodbye!")
            return

        if choice not in _MENU:
            print("Invalid option.")
            continue

        _, command = _MENU[choice]
        replacement = command(teams)
        if replacement is not None:
            teams = replacement


if __name__ == "__main__":
    main()
