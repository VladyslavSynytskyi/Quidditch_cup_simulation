"""Use the same rosters and match engine as the CLI, returning JSON for the worker."""

import json
import random
import re
import unicodedata
from dataclasses import asdict
from itertools import count
from weakref import WeakSet

from engine.catalogue import TeamIdentity, load_catalogue
from engine.models import ROLE_LIMITS, Player, Team, create_random_team
from engine.simulation import simulate_match_detailed


def random_roster(name):
    """Keep the CLI's numbered roles, except for the lone Keeper and Seeker."""
    team = create_random_team(name)
    for player in team.players:
        if ROLE_LIMITS[player.role] == 1:
            player.name = player.role
    return team


def checked_team_name(name):
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 60 or not name.strip().isprintable():
        raise ValueError("Enter a team name of up to 60 characters.")
    return name.strip()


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
    """Only My Teams persists across fixture changes. Temporary teams live in self.teams."""

    def __init__(self):
        self.catalogue = {entry.id: entry for entry in load_catalogue()}
        self._custom_ids = count(1)
        self.rosters = {}
        self.locked = False
        self.badges = {}
        self._cups = WeakSet()
        countries = [entry.id for entry in self.catalogue.values() if entry.kind == "country"]
        self.ids = random.sample(countries, 2)
        self.teams = tuple(random_roster(self.catalogue[key].name) for key in self.ids)

    @property
    def cup_links(self):
        return set().union(*(cup.links for cup in self._cups))

    @property
    def cup_locks(self):
        return set().union(*(cup.locks for cup in self._cups))

    def setup_json(self):
        return json.dumps({
            "catalogue": [self._entry(entry) for entry in self.catalogue.values()],
            "teams": self._lineups(),
        })

    def _entry(self, entry):
        data = asdict(entry)
        if entry.id in self.rosters:
            data.update(self.rosters[entry.id].to_dict())
        return data

    def _lineups(self):
        return [dict(team.to_dict(), catalogueId=key) for team, key in zip(self.teams, self.ids)]

    def _select(self, ids):
        active = dict(zip(self.ids, self.teams))
        self.teams = tuple(self.rosters.get(key) or active.get(key) or random_roster(self.catalogue[key].name)
                           for key in ids)
        self.ids = ids

    def select_json(self, selection):
        ids = json.loads(selection)
        if self.locked:
            raise ValueError("Finish the match before changing teams.")
        if (not isinstance(ids, list) or len(ids) != 2 or ids[0] == ids[1]
                or not all(isinstance(key, str) and key in self.catalogue for key in ids)):
            raise ValueError("Select two different teams from the catalogue.")
        self._select(ids)
        return json.dumps(self._lineups())

    @staticmethod
    def _name_key(name):
        # Keep import previews and conflict decisions in sync with JS teamNameKey.
        return unicodedata.normalize("NFC", name.strip()).lower()

    def _resolve(self, name, known, custom_id=None):
        name = checked_team_name(name)
        key = self._name_key(name)
        if key not in known:
            # Deleting a club must never cause a later creation to reuse a live ID.
            known[key] = TeamIdentity(custom_id or f"custom:{next(self._custom_ids)}", name, "custom")
        return known[key]

    def _check_unlocked(self, key):
        if key in self.cup_locks:
            raise ValueError("This team is playing in a tournament.")
        if self.locked and key in self.ids:
            raise ValueError("This team is playing. Finish the match first.")

    def checked_badge(self, badge):
        # The page decodes uploads and converts them to square PNGs.
        if badge is None:
            return None
        if isinstance(badge, str):
            entry = self.catalogue.get(badge)
            if entry and entry.kind != "custom":
                return badge
            if len(badge) <= 300000 and re.fullmatch(r"data:image/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*", badge):
                return badge
        raise ValueError("Choose a bundled badge or upload a PNG.")

    def _rename_target(self, entry, name):
        if entry.id not in self.rosters:
            raise ValueError("Only saved teams can be renamed.")
        custom_id = entry.id if entry.kind == "custom" else None
        known = {self._name_key(e.name): e for e in self.catalogue.values() if e.id != custom_id}
        target = self._resolve(name, known, custom_id)
        if target.id != entry.id and (target.id in self.rosters or target.id in self.ids):
            raise ValueError("This name already has a lineup.")
        return target

    def _release(self, key):
        del self.rosters[key]
        self.badges.pop(key, None)
        # A later team with the same name must be explicitly linked again.
        for cup in self._cups:
            cup.links.discard(key)
        if self.catalogue[key].kind == "custom":
            del self.catalogue[key]

    def _replace_side(self, key, replacement, lineup):
        side = self.ids.index(key)
        self.ids[side] = replacement
        teams = list(self.teams)
        teams[side] = lineup
        self.teams = tuple(teams)

    def remove_team_json(self, payload):
        """Release a saved name, keeping both exhibition slots playable."""
        data = json.loads(payload)
        key = data.get("id") if isinstance(data, dict) else None
        if not isinstance(key, str) or key not in self.rosters:
            raise ValueError("Choose a saved team.")
        self._check_unlocked(key)
        active = key in self.ids
        if active:
            replacement = key
            if self.catalogue[key].kind == "custom":
                replacement = data.get("replacement")
                if (not isinstance(replacement, str) or replacement not in self.catalogue
                        or replacement in self.ids):
                    raise ValueError("Choose a different replacement team.")
            lineup = self.rosters.get(replacement) if replacement != key else None
            if lineup is None:
                lineup = random_roster(self.catalogue[replacement].name)
            self._replace_side(key, replacement, lineup)
        self._release(key)
        return json.dumps({"releasedId": key, "teams": self._lineups() if active else None})

    def import_teams_json(self, payload):
        """Validate every roster before replacing any part of the collection or fixture."""
        data = json.loads(payload)
        if not isinstance(data, dict) or not isinstance(data.get("teams"), list) or not data["teams"]:
            raise ValueError("Choose a nonempty team list.")
        collection = data.get("collectionOnly") is True
        if self.locked and not collection:
            raise ValueError("Finish the match before changing teams.")
        known = {self._name_key(e.name): e for e in self.catalogue.values()}
        entries, rosters, badges = {}, {}, {}
        for item in data["teams"]:
            if not isinstance(item, dict):
                raise ValueError("Every team needs a name.")
            entry = self._resolve(item.get("name"), known)
            self._check_unlocked(entry.id)
            if entry.id in entries:
                raise ValueError("Duplicate team name.")
            entries[entry.id] = entry
            rosters[entry.id] = checked_roster(entry.name, item.get("players"))
            badges[entry.id] = self.checked_badge(item.get("badge"))

        ids = self.ids.copy() if collection else list(entries)[:2]
        if len(ids) == 1:
            if data.get("side") not in ("home", "away"):
                raise ValueError("Choose the home or away team.")
            ids = self.ids.copy()
            ids[0 if data["side"] == "home" else 1] = next(iter(entries))
            if ids[0] == ids[1]:
                raise ValueError("Choose two different teams.")
        self.catalogue.update(entries)
        self.rosters.update(rosters)
        self.badges.update(badges)
        changed = not collection or bool(entries.keys() & set(ids))
        if changed:
            self._select(ids)
        return json.dumps({"entries": [self._entry(e) for e in entries.values()],
                           "teams": self._lineups() if changed else None})

    def draft_json(self, key):
        if key is not None and key not in self.catalogue:
            raise ValueError("Choose a known team.")
        self._check_unlocked(key)
        return json.dumps([p.skill for p in create_random_team("").players])

    def save_lineup_json(self, payload):
        return json.dumps(self.save_lineup(json.loads(payload)))

    def _creation_target(self, data):
        """A new team can replace a saved or temporary lineup with confirmation."""
        known = {self._name_key(e.name): e for e in self.catalogue.values()}
        entry = self._resolve(data.get("name"), known)
        self._check_unlocked(entry.id)
        occupied = entry.id in self.ids or entry.id in self.rosters
        if occupied and data.get("replaceId") != entry.id:
            raise ValueError("Confirm replacement of the existing team.")
        return entry

    def _edit_target(self, data):
        """Resolve a possible rename and keep the original roster for slot checks."""
        key = data["id"]
        if not isinstance(key, str) or key not in self.catalogue:
            raise ValueError("Choose a known team.")
        self._check_unlocked(key)
        current = self.teams[self.ids.index(key)] if key in self.ids else self.rosters.get(key)
        if current is None and data.get("save") is not True:
            raise ValueError("Save this team to My Teams first.")
        entry = self.catalogue[key]
        if data.get("name", entry.name) != entry.name:
            entry = self._rename_target(entry, data["name"])
        return entry, current

    def _prepare_lineup(self, data):
        if not isinstance(data, dict) or "id" not in data:
            raise ValueError("Choose a team.")
        key = data["id"]
        if key is None and data.get("save") is True:
            entry = self._creation_target(data)
            key = entry.id
            current = None  # A replacement may use a different slot order.
        else:
            entry, current = self._edit_target(data)

        updated = checked_roster(entry.name, data.get("players"))
        if current and any(p.role != slot.role for p, slot in zip(updated.players, current.players)):
            raise ValueError("Keep each position in its original slot.")
        return key, entry, updated

    def save_lineup(self, data):
        """Save one shared roster, or apply an edit only to the current temporary side."""
        key, entry, updated = self._prepare_lineup(data)
        released = key if entry.id != key else None
        active = key in self.ids
        if data.get("save") is True or key in self.rosters:
            badge = self.checked_badge(data.get("badge"))
            if released:
                self._release(key)
            self.catalogue[entry.id] = entry
            self.rosters[entry.id] = updated
            self.badges[entry.id] = badge
        if active:
            self._replace_side(key, entry.id, updated)
        return {"entry": self._entry(entry), "releasedId": released,
                "teams": self._lineups() if active else None}


def simulate_match_json(teams):
    return json.dumps(simulate_match_detailed(*teams).to_dict())
