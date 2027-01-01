from cli.matches import select_match_teams, simulate_match
from cli.team_files import load_teams, save_teams
from cli.teams import add_player, create_team, list_teams, view_team
from cli.tournaments import run_tournament, select_group_rules, select_tournament_size, tournament_4_teams

# Preserve the original player and roster imports for callers of main.
from engine.models import Player as Player, Team as Team, create_random_team as create_random_team


def print_menu():
    print("\n=== Quidditch Simulation CLI ===")
    print("1. Create a new team")
    print("2. Add player to a team")
    print("3. View team info")
    print("4. List all teams")
    print("5. Create a random team")
    print("6. Save teams to file")
    print("7. Load teams from file")
    print("8. Simulate a match")
    print("9. Play a tournament")
    print("0. Exit")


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


def main():
    print("Unofficial, non-commercial fan project. No affiliation with or endorsement by Warner Bros. or J.K. Rowling.")
    teams = {}

    while True:
        print_menu()
        choice = input("Choose an option: ").strip()

        if choice == "1":
            create_team(teams)

        elif choice == "2":
            add_player(teams)

        elif choice == "3":
            view_team(teams)

        elif choice == "4":
            list_teams(teams)

        elif choice == "5":
            create_team(teams, random_roster=True)

        elif choice == "6":
            save_teams(teams)

        elif choice == "7":
            teams = load_teams(current=teams)

        elif choice == "8":
            _play_match(teams)

        elif choice == "9":
            _play_tournament()

        elif choice == "0":
            print("Goodbye!")
            break

        else:
            print("Invalid option.")

if __name__ == "__main__":
    main()
