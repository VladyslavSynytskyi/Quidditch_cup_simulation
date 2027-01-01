"""Terminal commands for creating teams and managing their rosters."""

import random

from engine.models import Player, Team, create_random_team


def create_team(teams, *, random_roster=False):
    prompt = "Enter new team name: " if random_roster else "Enter team name: "
    name = input(prompt).strip()
    if name in teams:
        print("Team already exists!")
        return

    if not random_roster:
        teams[name] = Team(name)
        print(f"Team '{name}' created.")
        answer = input("Do you want to auto-create random players for this team? (y/n): ")
        if answer.strip().lower() != "y":
            return

    teams[name] = create_random_team(name)
    print(f"Random team '{name}' created:")
    print(teams[name])


def _choose_role(team):
    available = team.missing_roles()
    if not available:
        print("Team already has all roles filled.")
        return None

    print("Roles you can add (remaining slots):")
    for role, count in available.items():
        print(f"- {role}: {count} left")
    role = input("Enter player role: ").strip().title()
    if role not in available:
        print(f"Cannot add more {role}s.")
        return None
    return role


def _read_skill():
    if input("Random skill? (y/n): ").strip().lower() == "y":
        return random.randint(1, 10)

    try:
        skill = int(input("Enter skill level (1-10): ").strip())
    except ValueError:
        print("Please enter a number.")
        return None
    if not 1 <= skill <= 10:
        print("Skill should be between 1 and 10.")
        return None
    return skill


def add_player(teams):
    if not teams:
        print("No teams created yet.")
        return
    team_name = input("Enter team name to add player to: ").strip()
    team = teams.get(team_name)
    if team is None:
        print("Team does not exist!")
        return

    role = _choose_role(team)
    if role is None:
        return
    name = input("Enter player name: ").strip()
    skill = _read_skill()
    if skill is None:
        return

    player = Player(name or f"{role} {team.count_role(role) + 1}", role, skill)
    if team.add_player(player):
        print(f"Added {player} to team '{team_name}'.")


def view_team(teams):
    name = input("Enter team name: ").strip()
    print(teams.get(name, "Team not found."))


def list_teams(teams):
    if not teams:
        print("No teams created yet.")
    for name in teams:
        print(f"- {name}")
