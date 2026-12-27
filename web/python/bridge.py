"""Use the same rosters and match engine as the CLI, returning JSON for the worker."""

import json
from dataclasses import asdict
from pathlib import Path

from engine.catalogue import load_catalogue
from engine.simulation import simulate_match_detailed
from models import Team


def load_teams(filename=Path(__file__).resolve().parents[2] / "DenSKo.json"):
    rosters = json.loads(Path(filename).read_text(encoding="utf-8"))
    home, away = (Team.from_dict(roster) for roster in rosters)
    if home.name == away.name or home.missing_roles() or away.missing_roles():
        raise ValueError("The preview needs two distinct teams with complete rosters.")
    return home, away


def setup_json(teams):
    """Send the catalogue once at startup, separately from the active rosters."""
    return json.dumps({
        "catalogue": [asdict(entry) for entry in load_catalogue()],
        "teams": [team.to_dict() for team in teams],
    })


def simulate_match_json(teams):
    return json.dumps(simulate_match_detailed(*teams).to_dict())
