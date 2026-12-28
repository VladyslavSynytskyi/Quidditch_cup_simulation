"""House Cup commands for the browser worker."""

import json

from web.python.cup_lineups import CupLineups
from web.python.tournament_file import HOUSES, progress, restore, snapshot


class HouseCupSession:
    """Keep tournament progress separate from the exhibition fixture."""

    def __init__(self, fixture):
        self.fixture = fixture
        self.cup_id = 0
        self.lineups = CupLineups(fixture, HOUSES)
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
        if self.lineups.mode is None:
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
            self.lineups.release()
            self.cup = self.frozen = None
            return {"cupId": cup_id, "lockedIds": []}
        if not self.cup:
            if action == "start":
                self.cup, self.frozen = self.lineups.start()
                return self._summary()
            if action in ("choose", "edit"):
                change = self.lineups.change(request)
                return {**self._draft(), **change}
            raise ValueError("Start the cup before playing a fixture.")
        if action == "lineups":
            return {"cupId": cup_id, "mode": self.lineups.mode, "lineups": self.frozen}
        if action == "export":
            return {"snapshot": snapshot(self.cup, self.lineups.mode, self.frozen)}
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
            self.lineups.unlock()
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
                  and self.fixture.badges.get(key) == slot["badge"]):
                options[key] = "link"
            elif key in self.fixture.cup_locks:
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
        if self.lineups.mode is not None:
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
                entry["badge"] = self.fixture.badges[entry["id"]]
        self.cup_id += 1
        self.cup = candidate
        self.frozen = lineups
        # Importing final results can save teams but must never lock them.
        self.lineups.restore(data["mode"], links if candidate.next_fixture else ())
        return {**self._summary(), "mode": self.lineups.mode, "lineups": lineups,
                "selectedIds": sorted(links), **changes}

    def _setup(self, request):
        if self.lineups.mode is not None:
            raise ValueError("Discard the current cup before creating another.")
        links = request.get("linkedIds", [])
        if not isinstance(links, list):
            raise ValueError("Choose a list of houses.")
        self.lineups.setup(request.get("mode"), links)
        self.cup_id += 1
        return self._draft()

    def _draft(self):
        return {"cupId": self.cup_id, "mode": self.lineups.mode, "lineups": self.lineups.draft()}

    def _summary(self):
        return {"cupId": self.cup_id, "lockedIds": self.lineups.locked_ids, **progress(self.cup)}
