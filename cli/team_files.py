"""Save and load CLI team collections in the original JSON list format."""

import json

from engine.models import Team


def _write_teams(filename, teams):
    data = [team.to_dict() for team in teams.values()]
    with open(filename, "w") as stream:
        json.dump(data, stream, indent=2)


def _read_teams(filename):
    with open(filename) as stream:
        data = json.load(stream)
    teams = {}
    for entry in data:
        team = Team.from_dict(entry)
        teams[team.name] = team
    return teams


def save_teams(teams):
    filename = input("Enter filename to save teams (e.g., teams.json): ").strip()
    if not filename:
        print("Invalid filename.")
        return
    _write_teams(filename, teams)
    print(f"Teams saved to {filename}")


def load_teams():
    filename = input("Enter filename to load teams from (e.g., teams.json): ").strip()
    if not filename:
        print("Invalid filename.")
        return {}
    try:
        teams = _read_teams(filename)
    except FileNotFoundError:
        print(f"No file named {filename} found.")
        return {}
    print(f"Loaded {len(teams)} teams from {filename}")
    return teams
