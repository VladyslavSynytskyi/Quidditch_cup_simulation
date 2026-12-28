"""House Cup commands for the browser worker."""

import json

from engine.tournaments import Tournament
from models import Team
from web.python.bridge import checked_roster, random_roster
from web.python.tournament_file import HOUSES, progress, restore, snapshot


class HouseCupSession:
    """Keep tournament progress separate from the exhibition fixture."""

    def __init__(self, fixture):
        self.fixture = fixture
        self.cup_id = 0
        self.mode = None
        self.private = {}
        self.frozen = None
        self.cup = None
        self.pending = None
        self.replaying = None

    def command_json(self, payload, *, report_file_errors=False):
        request = json.loads(payload)
        if not isinstance(request, dict):
            raise ValueError("Expected a House Cup command.")
        try:
            response = self._command(request)
        except ValueError as error:
            if not report_file_errors or request.get("action") not in ("preview", "restore"):
                raise
            response = {"fileError": str(error)}
        return json.dumps(response)

    def _command(self, request):
        action = request.get("action")
        if action == "setup":
            return self._setup(request)
        if action in ("preview", "restore"):
            return self._load_file(request)
        if self.mode is None:
            raise ValueError("Set up a House Cup first.")
        if action == "status":
            return self._summary() if self.cup else self._draft()
        cup_id = request.get("cupId")
        if type(cup_id) is not int or cup_id != self.cup_id:
            raise ValueError("This request belongs to a different cup.")
        if self.pending is not None and action not in ("finish-watched", "lineups"):
            raise ValueError("Finish watching the current match first.")
        if self.replaying is not None and action not in ("end-replay", "lineups"):
            raise ValueError("Return to the cup before continuing.")
        if action == "discard":
            if self.cup and self.cup.next_fixture and request.get("confirmed") is not True:
                raise ValueError("Confirm before abandoning a live cup.")
            self.fixture.cup_locked = False
            self.fixture.cup_links.clear()
            self.private.clear()
            self.cup = self.frozen = self.mode = None
            return {"cupId": cup_id, "lockedIds": []}
        if not self.cup:
            if action == "start":
                return self._start()
            if action in ("choose", "edit"):
                return self._change_house(request)
            raise ValueError("Start the cup before playing a fixture.")
        if action == "lineups":
            return {"cupId": cup_id, "mode": self.mode, "lineups": self.frozen}
        if action == "export":
            return {"snapshot": snapshot(self.cup, self.mode, self.frozen)}
        if action not in ("simulate-next", "watch-next", "finish-watched", "finish-cup",
                          "recording", "replay", "end-replay"):
            raise ValueError("Lineups are fixed after kickoff.")
        number = request.get("fixtureNumber")
        if type(number) is not int or number < 1:
            raise ValueError("Choose a valid fixture number.")
        results = self.cup.rounds[0].results
        if action == "end-replay":
            if self.replaying != number:
                raise ValueError("This replay is not active.")
            self.replaying = None
            return {"cupId": cup_id}
        if action in ("recording", "replay"):
            if number > len(results):
                raise ValueError("This fixture has not been played.")
            if action == "replay":
                self.replaying = number
            return {"cupId": cup_id, "fixtureNumber": number, "recording": results[number - 1].to_dict()}
        if not self.cup.next_fixture or number != len(results) + 1:
            raise ValueError("Only the next scheduled fixture can be played.")
        if action == "watch-next":
            self.pending = self.cup.generate_next_result()
            return {"cupId": cup_id, "fixtureNumber": number, "recording": self.pending.to_dict()}
        if action == "finish-watched":
            if self.pending is None:
                raise ValueError("There is no match awaiting full time.")
            # Only commit the original recording held by the worker.
            self.cup.record_result(self.pending)
            self.pending = None
        elif action == "finish-cup":
            if request.get("confirmed") is not True:
                raise ValueError("Confirm before simulating the remaining fixtures.")
            self.cup.simulate_remaining()
        else:
            self.cup.simulate_next()
        if not self.cup.next_fixture:
            self.fixture.cup_locked = False
            self.fixture.cup_links.clear()
        return self._summary()

    def _link_options(self, lineups):
        # Source describes the original kickoff. Every import makes a fresh
        # choice for each house against the current My Teams collection.
        options = {}
        for slot in lineups:
            key = slot["id"]
            saved = self.fixture.rosters.get(key)
            if self.fixture.locked and key in self.fixture.ids:
                options[key] = "locked"
            elif saved is None:
                options[key] = "save"
            elif (saved.to_dict()["players"] == slot["players"]
                  and self.fixture.house_badges.get(key) == slot["badge"]):
                options[key] = "link"
            elif self.fixture.cup_locked and key in self.fixture.cup_links:
                options[key] = "locked"
            else:
                options[key] = "replace"
        return options

    def _load_file(self, request):
        if self.pending is not None or self.replaying is not None:
            raise ValueError("Return to the cup before importing a tournament.")
        data = request.get("snapshot")
        candidate = restore(data, self.fixture.checked_badge)
        lineups = data["lineups"]
        options = self._link_options(lineups)
        if request["action"] == "preview":
            return {"preview": {**progress(candidate), "mode": data["mode"],
                                "lineups": lineups, "linkOptions": options}}
        if self.mode is not None:
            if (request.get("confirmed") is not True or type(request.get("cupId")) is not int
                    or request["cupId"] != self.cup_id):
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
        writes = [slot for slot in lineups if links.get(slot["id"]) in ("save", "replace")]
        changes = {}
        if writes:
            # The collection importer checks all locks and rosters before committing.
            changes = json.loads(self.fixture.import_teams_json(json.dumps(
                {"collectionOnly": True, "teams": writes})))
            for entry in changes["entries"]:
                entry["badge"] = self.fixture.house_badges[entry["id"]]
        self.cup_id += 1
        self.cup = candidate
        self.mode = data["mode"]
        self.frozen = lineups
        self.private.clear()
        self.fixture.cup_locked = bool(candidate.next_fixture)
        # Importing final results can save teams but must never lock them.
        self.fixture.cup_links = set(links) if self.fixture.cup_locked else set()
        return {**self._summary(), "mode": self.mode, "lineups": lineups,
                "selectedIds": sorted(links), **changes}

    def _setup(self, request):
        if self.mode is not None:
            raise ValueError("Discard the current cup before creating another.")
        mode = request.get("mode")
        links = request.get("linkedIds", [])
        if mode not in ("mine", "temporary") or not isinstance(links, list):
            raise ValueError("Choose a setup mode and a list of houses.")
        if mode == "temporary" and links:
            raise ValueError("Temporary teams cannot use My Teams.")
        for key in links:
            self._check_link(key)
        if len(links) != len(set(links)):
            raise ValueError("Choose each house once.")
        self.private = {key: (random_roster(name), None) for key, name in HOUSES.items() if key not in links}
        self.fixture.cup_links.update(links)
        self.mode = mode
        self.cup_id += 1
        return self._draft()

    def _check_link(self, key):
        if not isinstance(key, str) or key not in HOUSES or key not in self.fixture.rosters:
            raise ValueError("Choose a saved house.")
        self.fixture._check_unlocked(key)

    def _draft(self):
        # Resolve links on every read so imports and edits in other views are visible.
        lineups = []
        for key, name in HOUSES.items():
            if key in self.fixture.cup_links:
                team, badge = self.fixture.rosters[key], self.fixture.house_badges.get(key)
                source = "linked"
            elif key in self.private:
                team, badge = self.private[key]
                source = "private"
            else:
                team, badge = None, None
                source = "missing"
            lineups.append({"id": key, "name": name, "source": source, "badge": badge,
                            "players": team.to_dict()["players"] if team else None})
        return {"cupId": self.cup_id, "mode": self.mode, "lineups": lineups}

    def _change_house(self, request):
        key = request.get("id")
        if not isinstance(key, str) or key not in HOUSES:
            raise ValueError("Choose one of the four houses.")
        if request["action"] == "choose":
            if request.get("source") == "private":
                self.private[key] = (random_roster(HOUSES[key]), None)
                self.fixture.cup_links.discard(key)
            elif request.get("source") == "linked" and self.mode == "mine":
                self._check_link(key)
                self.fixture.cup_links.add(key)
                self.private.pop(key, None)
            else:
                raise ValueError("Choose an available lineup source.")
            return self._draft()

        linked = key in self.fixture.cup_links
        if not linked and key not in self.private:
            raise ValueError("Choose a lineup for this house first.")
        save = request.get("save", False)
        if type(save) is not bool or (save and self.mode != "mine"):
            raise ValueError("Temporary teams cannot be saved to My Teams.")
        badge = self.fixture.checked_badge(request.get("badge"))
        players = request.get("players")
        if linked or save:
            # Saving a generated house uses the same replacement and lock checks
            # as creating a team with an existing name in My Teams.
            change = self.fixture.save_lineup({
                "id": key if linked else None, "name": HOUSES[key], "save": True,
                "players": players, "badge": badge, "replaceId": request.get("replaceId"),
            })
            change["entry"]["badge"] = badge
            self.fixture.cup_links.add(key)
            self.private.pop(key, None)
            return {**self._draft(), **change}
        team = checked_roster(HOUSES[key], players)
        self.private[key] = (team, badge)
        return self._draft()

    def _start(self):
        for key in self.fixture.cup_links:
            self._check_link(key)
        lineups = self._draft()["lineups"]
        if any(slot["source"] == "missing" for slot in lineups):
            raise ValueError("Replace the missing house before kickoff.")
        self.cup = Tournament({slot["name"]: Team.from_dict(slot) for slot in lineups})
        self.frozen = lineups
        self.private.clear()
        self.fixture.cup_locked = True
        return self._summary()

    def _summary(self):
        return {"cupId": self.cup_id, "lockedIds": sorted(self.fixture.cup_links), **progress(self.cup)}
