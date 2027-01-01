"""Save and load CLI team collections in the original JSON list format."""

import json

from engine.models import Team


def _write_teams(filename, teams):
    data = [team.to_dict() for team in teams.values()]
    with open(filename, "w") as stream:
        json.dump(data, stream, indent=2)


def _read_team(entry):
    if not isinstance(entry["name"], str) or not isinstance(entry["players"], list):
        raise ValueError("Expected a team name and a list of players")

    team = Team.from_dict(entry)
    # The engine skips players that exceed role limits. Reject a lossy import.
    if len(team.players) != len(entry["players"]):
        raise ValueError("Invalid roster")
    for player in team.players:
        if not isinstance(player.name, str):
            raise ValueError("Invalid player name")
        if type(player.skill) is not int or not 1 <= player.skill <= 10:
            raise ValueError("Invalid player skill")
    return team


def _read_teams(filename):
    with open(filename) as stream:
        data = json.load(stream)
    if not isinstance(data, list):
        raise ValueError("Expected a list of teams")
    teams = {}
    for entry in data:
        team = _read_team(entry)
        teams[team.name] = team
    return teams


def save_teams(teams):
    filename = input("Enter filename to save teams (e.g., teams.json): ").strip()
    if not filename:
        print("Invalid filename.")
        return
    _write_teams(filename, teams)
    print(f"Teams saved to {filename}")


def load_teams(*, current=None):
    """Replace the collection only on success. Standalone callers start empty."""
    if current is None:
        current = {}
    filename = input("Enter filename to load teams from (e.g., teams.json): ").strip()
    if not filename:
        print("Invalid filename.")
        return current
    try:
        teams = _read_teams(filename)
    except FileNotFoundError:
        print(f"No file named {filename} found.")
    except OSError:
        print(f"Could not read {filename}.")
    except (ValueError, KeyError, TypeError):
        print("Invalid team file.")
    else:
        print(f"Loaded {len(teams)} teams from {filename}")
        return teams
    return current
