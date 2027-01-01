"""Private and shared lineups for a single tournament."""

import json

from engine.models import Team
from engine.tournaments import Tournament
from web.python.bridge import checked_roster, random_roster


def _local_ids(fixture, lineups):
    # Custom IDs are session-local. A file's custom:1 can be a different club here.
    by_name = {fixture._name_key(e.name): e.id for e in fixture.catalogue.values()}
    return {slot["id"]: by_name.get(fixture._name_key(slot["name"])) for slot in lineups}


def link_options(fixture, lineups):
    # Source describes the original kickoff. Every import makes a fresh
    # choice for each team against the current My Teams collection.
    options = {}
    local = _local_ids(fixture, lineups)
    for slot in lineups:
        key = local[slot["id"]]
        saved = fixture.rosters.get(key)
        if fixture.locked and key in fixture.ids:
            options[slot["id"]] = "locked"
        elif saved is None:
            options[slot["id"]] = "save"
        elif (saved.to_dict()["players"] == slot["players"]
              and fixture.badges.get(key) == slot["badge"]):
            options[slot["id"]] = "link"
        elif key in fixture.cup_locks:
            options[slot["id"]] = "locked"
        else:
            options[slot["id"]] = "replace"
    return options, local


def apply_links(fixture, request, options, active_id):
    """Recheck consent and update My Teams only after validating the entire file."""
    if active_id is not None:
        if (request.get("confirmed") is not True or type(request.get("cupId")) is not int
                or request["cupId"] != active_id):
            raise ValueError("Confirm replacement of the current cup.")
    elif request.get("cupId") is not None:
        raise ValueError("The previous cup has already closed.")

    # An omitted choice always means use the file's private copy. Recheck
    # against today's collection even if the caller previewed the file.
    links = request.get("links", {})
    if not isinstance(links, dict) or any(
            choice not in ("link", "save", "replace") or options.get(key) != choice
            for key, choice in links.items()):
        raise ValueError("Review the saved lineup choices again before importing.")
    writes = [slot for slot in request["snapshot"]["lineups"] if links.get(slot["id"]) in ("save", "replace")]
    changes = {}
    if writes:
        # The collection importer checks all locks and rosters before committing.
        changes = json.loads(fixture.import_teams_json(json.dumps(
            {"collectionOnly": True, "teams": writes})))
        for entry in changes["entries"]:
            entry["badge"] = fixture.badges[entry["id"]]
    local = _local_ids(fixture, request["snapshot"]["lineups"])
    # Keep file IDs for the frozen draw and use local IDs only for My Teams.
    return {key: local[key] for key in links}, changes


class CupLineups:
    def __init__(self, fixture, names):
        self.fixture = fixture
        self.links = set()
        self.locks = set()
        fixture._cups.add(self)
        self.names = names  # Catalogue ID -> name, in draw order.
        self.private = {}
        self.mode = None

    @property
    def locked_ids(self):
        return sorted(self.locks)

    def unlock(self):
        self.locks.clear()
        self.links.clear()

    def release(self):
        self.unlock()
        self.private.clear()
        self.mode = None

    def restore(self, mode, links):
        self.release()
        self.mode = mode
        self.links.update(links)
        self.locks.update(links)

    def setup(self, mode, links=(), *, roster_factory=random_roster):
        if mode not in ("mine", "temporary"):
            raise ValueError("Choose a lineup mode.")
        if mode == "temporary" and links:
            raise ValueError("Temporary teams cannot use My Teams.")
        for key in links:
            self._check_link(key)
        if len(links) != len(set(links)):
            raise ValueError("Choose each team once.")
        self.private = {key: (roster_factory(name), None) for key, name in self.names.items()
                        if key not in links}
        self.links.update(links)
        self.mode = mode

    def _check_link(self, key, *, draw=None):
        names = self.names if draw is None else draw
        if not isinstance(key, str) or key not in names or key not in self.fixture.rosters:
            raise ValueError("Choose a saved team in this draw.")
        # Another cup may already hold this lineup read-only.
        if self.fixture.locked and key in self.fixture.ids:
            raise ValueError("This team is playing. Finish the match first.")

    def reorder(self, names, links):
        """Apply a validated draft in playing order. Only newcomers need players."""
        if not isinstance(links, list) or (links and self.mode != "mine"):
            raise ValueError("Only Use My Teams can link saved teams.")
        for key in links:
            self._check_link(key, draw=names)
            if key in self.names:
                raise ValueError("Moving a team must preserve its current lineup.")
        if len(set(links)) != len(links):
            raise ValueError("Choose each saved team once.")
        private = {key: self.private[key] for key in names if key in self.private}
        for key, name in names.items():
            if key not in self.names and key not in links:
                private[key] = (random_roster(name), None)
        # Retained teams may be linked, private or awaiting a missing lineup.
        self.links.intersection_update(names)
        self.links.update(links)
        self.names = names
        self.private = private

    def draft(self):
        # Resolve links on every read so imports and edits in other views are visible.
        slots = []
        for key, name in self.names.items():
            if key in self.links:
                team, badge = self.fixture.rosters[key], self.fixture.badges.get(key)
                source = "linked"
            elif key in self.private:
                team, badge = self.private[key]
                source = "private"
            else:
                team, badge = None, None
                source = "missing"
            slots.append({"id": key, "name": name, "source": source, "badge": badge,
                          "players": team.to_dict()["players"] if team else None})
        return slots

    def change(self, request):
        key = request.get("id")
        if not isinstance(key, str) or key not in self.names:
            raise ValueError("Choose a team in this draw.")
        if request["action"] == "choose":
            if request.get("source") == "private":
                if self.fixture.catalogue[key].kind == "custom":
                    raise ValueError("Custom clubs use their saved lineup.")
                self.private[key] = (random_roster(self.names[key]), None)
                self.links.discard(key)
            elif request.get("source") == "linked" and self.mode == "mine":
                self._check_link(key)
                self.links.add(key)
                self.private.pop(key, None)
            else:
                raise ValueError("Choose an available lineup source.")
            return {}

        linked = key in self.links
        if not linked and key not in self.private:
            raise ValueError("Choose a lineup for this team first.")
        save = request.get("save", False)
        if type(save) is not bool or (save and self.mode != "mine"):
            raise ValueError("Temporary teams cannot be saved to My Teams.")
        badge = self.fixture.checked_badge(request.get("badge"))
        players = request.get("players")
        if linked or save:
            # Treat a private team's first save as a creation so same-name
            # replacements require the same confirmation as in My Teams.
            change = self.fixture.save_lineup({
                "id": key if linked else None, "name": self.names[key], "save": True,
                "players": players, "badge": badge, "replaceId": request.get("replaceId"),
            })
            change["entry"]["badge"] = badge
            self.links.add(key)
            self.private.pop(key, None)
            return change
        self.private[key] = (checked_roster(self.names[key], players), badge)
        return {}

    def start(self, fifa_style=True):
        for key in self.links:
            self._check_link(key)
        slots = self.draft()
        if any(slot["source"] == "missing" for slot in slots):
            raise ValueError("Replace the missing team before kickoff.")
        cup = Tournament({slot["name"]: Team.from_dict(slot) for slot in slots}, fifa_style)
        self.locks.update(self.links)
        self.private.clear()
        return cup, slots
