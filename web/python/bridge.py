"""Use the same rosters and match engine as the CLI, returning JSON for the worker."""

import json
from dataclasses import asdict
from pathlib import Path

from engine.catalogue import load_catalogue
from engine.simulation import simulate_match_detailed
from models import Team, create_random_team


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
        self.rosters = {ids[team.name]: team for team in self.teams}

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
                self.rosters[key] = create_random_team(self.catalogue[key].name)
        self.teams = tuple(self.rosters[key] for key in ids)
        return json.dumps([dict(team.to_dict(), catalogueId=key)
                           for team, key in zip(self.teams, ids)])


def simulate_match_json(teams):
    return json.dumps(simulate_match_detailed(*teams).to_dict())
