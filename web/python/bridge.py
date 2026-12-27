"""Use the same rosters and match engine as the CLI, returning JSON for the worker."""

import json
import random
from dataclasses import asdict
from pathlib import Path

from engine.catalogue import load_catalogue
from engine.simulation import simulate_match_detailed
from models import Player, Team, create_random_team


GIVEN_NAMES = (
    "Ari", "Bea", "Cleo", "Dara", "Elio", "Finn", "Gia", "Hugo", "Inez", "Jules",
    "Kai", "Leila", "Mika", "Noor", "Omar", "Priya", "Remy", "Sofia", "Tariq", "Yuna",
)
FAMILY_NAMES = (
    "Vale", "Thorne", "Park", "Khan", "Cruz", "Sato", "Moreau", "Silva", "Okafor", "Lund",
    "Chen", "Singh", "Santos", "Kaya", "Kim", "Costa", "Berg", "Rossi", "Diaz", "Reed",
)


def random_roster(name):
    """Use the engine's positions and skills, adding fictional names for the browser."""
    team = create_random_team(name)
    count = len(team.players)
    for player, first, last in zip(team.players, random.sample(GIVEN_NAMES, count),
                                   random.sample(FAMILY_NAMES, count)):
        player.name = f"{first} {last}"
    return team


def load_teams(filename=Path(__file__).resolve().parents[2] / "DenSKo.json"):
    rosters = json.loads(Path(filename).read_text(encoding="utf-8"))
    home, away = (Team.from_dict(roster) for roster in rosters)
    if home.name == away.name or home.missing_roles() or away.missing_roles():
        raise ValueError("The preview needs two distinct teams with complete rosters.")
    return home, away


class MatchSetup:
    """Keep one base roster per team for the lifetime of the browser worker."""

    def __init__(self):
        self.catalogue = {entry.id: entry for entry in load_catalogue()}
        self.teams = load_teams()
        # Only the bundled legacy rosters need a name lookup.
        ids = {entry.name: entry.id for entry in self.catalogue.values()}
        self.ids = [ids[team.name] for team in self.teams]
        self.rosters = dict(zip(self.ids, self.teams))

    def setup_json(self):
        return json.dumps({
            "catalogue": [asdict(entry) for entry in self.catalogue.values()],
            "teams": [team.to_dict() for team in self.teams],
        })

    def select_json(self, selection):
        ids = json.loads(selection)
        if (not isinstance(ids, list) or len(ids) != 2 or ids[0] == ids[1]
                or not all(isinstance(key, str) and key in self.catalogue for key in ids)):
            raise ValueError("Select two different teams from the catalogue.")

        for key in ids:
            if key not in self.rosters:
                self.rosters[key] = random_roster(self.catalogue[key].name)
        self.ids = ids
        return self._lineups_json()

    def _lineups_json(self):
        self.teams = tuple(self.rosters[key] for key in self.ids)
        return json.dumps([dict(team.to_dict(), catalogueId=key)
                           for team, key in zip(self.teams, self.ids)])

    def draft_json(self, key):
        if key not in self.ids:
            raise ValueError("Choose a team in this match.")
        return json.dumps(random_roster(self.catalogue[key].name).to_dict()["players"])

    def save_lineup_json(self, payload):
        """Validate all seven slots before replacing the active, cached roster."""
        data = json.loads(payload)
        if not isinstance(data, dict) or data.get("id") not in self.ids:
            raise ValueError("Choose a team in this match.")
        key = data["id"]
        current = self.rosters[key]
        players = data.get("players")
        if not isinstance(players, list) or len(players) != len(current.players):
            raise ValueError("A lineup needs seven players.")
        updated = Team(current.name)
        for slot, player in zip(current.players, players):
            if not isinstance(player, dict) or player.get("role") != slot.role:
                raise ValueError("Keep each position in its original slot.")
            name, skill = player.get("name"), player.get("skill")
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 60:
                raise ValueError("Enter a name of up to 60 characters for each player.")
            if type(skill) is not int or not 1 <= skill <= 10:
                raise ValueError("Skills must be whole numbers from 1 to 10.")
            updated.add_player(Player(name.strip(), slot.role, skill))
        self.rosters[key] = updated
        return self._lineups_json()


def simulate_match_json(teams):
    return json.dumps(simulate_match_detailed(*teams).to_dict())
