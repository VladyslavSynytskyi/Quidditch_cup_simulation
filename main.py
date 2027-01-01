import json

from cli.matches import simulate_match
from cli.teams import add_player, create_team, list_teams, view_team
from cli.tournaments import tournament_4_teams, run_tournament
from engine.models import Team

# Preserve the original player and roster imports for callers of main.
from engine.models import Player as Player, create_random_team as create_random_team


def save_teams(teams):
    filename = input("Enter filename to save teams (e.g., teams.json): ").strip()
    if not filename:
        print("Invalid filename.")
        return
    data = [team.to_dict() for team in teams.values()]
    with open(filename, "w") as f:
        json.dump(data, f, indent=2)
    print(f"Teams saved to {filename}")

def load_teams():
    filename = input("Enter filename to load teams from (e.g., teams.json): ").strip()
    if not filename:
        print("Invalid filename.")
        return {}
    try:
        with open(filename, "r") as f:
            data = json.load(f)
        teams = {}
        for team_data in data:
            team = Team.from_dict(team_data)
            teams[team.name] = team
        print(f"Loaded {len(teams)} teams from {filename}")
        return teams
    except FileNotFoundError:
        print(f"No file named {filename} found.")
        return {}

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
            teams = load_teams()

        elif choice == "8":
            if len(teams) < 2:
                print("You need at least two teams to simulate a match.")
                continue
            print("Available teams:")
            list_teams(teams)
            team1_name = input("Enter name of Team 1: ").strip()
            team2_name = input("Enter name of Team 2: ").strip()
            if team1_name not in teams or team2_name not in teams:
                print("One or both teams not found.")
                continue
            if team1_name == team2_name:
                print("Choose two different teams.")
                continue
            team1 = teams[team1_name]
            team2 = teams[team2_name]
            if len(team1.players) != 7 or len(team2.players) != 7:
                print("Both teams must have 7 players.")
                continue
            simulate_match(team1, team2)

        elif choice == "9":
            try:
                number_of_teams = int(input("How many teams do you want to simulate? (4/16/32/64): ").strip())
            except ValueError:
                print("Please enter a valid number (4, 16, 32, or 64).")
                continue
            if number_of_teams not in [4, 16, 32, 64]:
                print("Invalid number of teams. Please enter 4, 16, 32, or 64.")
                continue
            if number_of_teams == 4:
                tournament_4_teams()
            else:
                style = input("Group rules (standard/canon): ").strip().lower()
                if style in ("standard", "fifa"):
                    run_tournament(number_of_teams, True)
                elif style == "canon":
                    run_tournament(number_of_teams, False)
                else: 
                    print("Invalid input. Please enter 'standard' or 'canon'.")
                    continue

        elif choice == "0":
            print("Goodbye!")
            break

        else:
            print("Invalid option.")

if __name__ == "__main__":
    main()
