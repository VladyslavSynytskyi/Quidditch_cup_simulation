"""Use the same rosters and match engine as the CLI, returning JSON for the worker."""

import json
from dataclasses import asdict
from pathlib import Path

from engine.catalogue import TeamIdentity, load_catalogue
from engine.simulation import simulate_match_detailed
from models import ROLE_LIMITS, Player, Team, create_random_team


def random_roster(name):
    """Keep the CLI's numbered roles, except for the lone Keeper and Seeker."""
    team = create_random_team(name)
    for player in team.players:
        if ROLE_LIMITS[player.role] == 1:
            player.name = player.role
    return team


def load_teams(filename=Path(__file__).resolve().parents[2] / "DenSKo.json"):
    rosters = json.loads(Path(filename).read_text(encoding="utf-8"))
    home, away = (Team.from_dict(roster) for roster in rosters)
    if home.name == away.name or home.missing_roles() or away.missing_roles():
        raise ValueError("The preview needs two distinct teams with complete rosters.")
    return home, away


def checked_roster(name, players):
    """Validate before Team.add_player can silently drop an invalid slot."""
    if not isinstance(players, list) or len(players) != sum(ROLE_LIMITS.values()):
        raise ValueError("A lineup needs seven players.")
    team = Team(name)
    for player in players:
        if not isinstance(player, dict) or not isinstance(player.get("role"), str):
            raise ValueError("Every player needs a position.")
        label, skill = player.get("name"), player.get("skill")
        if not isinstance(label, str) or not 1 <= len(label.strip()) <= 60:
            raise ValueError("Enter a name of up to 60 characters for each player.")
        if type(skill) is not int or not 1 <= skill <= 10:
            raise ValueError("Skills must be whole numbers from 1 to 10.")
        if not team.can_add_role(player["role"]):
            raise ValueError("Invalid combination of positions.")
        team.add_player(Player(label.strip(), player["role"], skill))
    return team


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
        return json.dumps(self._lineups())

    def _lineups(self):
        self.teams = tuple(self.rosters[key] for key in self.ids)
        return [dict(team.to_dict(), catalogueId=key) for team, key in zip(self.teams, self.ids)]

    def import_teams_json(self, payload):
        """Validate the entire CLI team list before changing the current match."""
        data = json.loads(payload)
        if not isinstance(data, dict) or not isinstance(data.get("teams"), list) or not data["teams"]:
            raise ValueError("Choose a nonempty team list.")
        known = {entry.name.casefold(): entry for entry in self.catalogue.values()}
        entries, rosters = {}, {}
        for item in data["teams"]:
            if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                raise ValueError("Every team needs a name.")
            name = item["name"].strip()
            if not 1 <= len(name) <= 60 or not name.isprintable():
                raise ValueError("Enter a team name of up to 60 characters.")
            entry = known.get(name.casefold())
            if entry is None:
                entry = TeamIdentity(f"custom:{len(known)}", name, "custom")
                known[name.casefold()] = entry
            if entry.id in entries:
                raise ValueError("Duplicate team name.")
            entries[entry.id] = entry
            rosters[entry.id] = checked_roster(entry.name, item.get("players"))

        ids = list(entries)[:2]
        if len(ids) == 1:
            if data.get("side") not in ("home", "away"):
                raise ValueError("Choose the home or away team.")
            ids = self.ids.copy()
            ids[0 if data["side"] == "home" else 1] = next(iter(entries))
            if ids[0] == ids[1]:
                raise ValueError("Choose two different teams.")
        self.catalogue.update(entries)
        self.rosters.update(rosters)
        self.ids = ids
        return json.dumps({"entries": [asdict(e) for e in entries.values()], "teams": self._lineups()})

    def draft_json(self, key):
        if key not in self.ids:
            raise ValueError("Choose a team in this match.")
        return json.dumps([p.skill for p in create_random_team(self.catalogue[key].name).players])

    def save_lineup_json(self, payload):
        """Validate all seven slots before replacing the active, cached roster."""
        data = json.loads(payload)
        if not isinstance(data, dict) or data.get("id") not in self.ids:
            raise ValueError("Choose a team in this match.")
        key = data["id"]
        current = self.rosters[key]
        updated = checked_roster(current.name, data.get("players"))
        if any(p.role != slot.role for p, slot in zip(updated.players, current.players)):
            raise ValueError("Keep each position in its original slot.")
        self.rosters[key] = updated
        return json.dumps(self._lineups())


def simulate_match_json(teams):
    return json.dumps(simulate_match_detailed(*teams).to_dict())
