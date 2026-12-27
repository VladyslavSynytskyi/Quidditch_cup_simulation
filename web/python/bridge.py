"""Use the same rosters and match engine as the CLI, returning JSON for the worker."""

import json
from pathlib import Path

from engine.simulation import simulate_match_detailed
from models import Team


def load_teams(filename=Path(__file__).resolve().parents[2] / "DenSKo.json"):
    rosters = json.loads(Path(filename).read_text(encoding="utf-8"))
    home, away = (Team.from_dict(roster) for roster in rosters)
    if home.name == away.name or home.missing_roles() or away.missing_roles():
        raise ValueError("The preview needs two distinct teams with complete rosters.")
    return home, away


def simulate_match_json(teams):
    return json.dumps(simulate_match_detailed(*teams).to_dict())
