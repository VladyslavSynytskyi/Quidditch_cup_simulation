"""Run a World Cup in the browser worker, keeping match recordings in Python."""

import json

from engine.draws import draw_replacements, draw_world_cup
from engine.models import create_random_team
from web.python.bridge import random_roster
from web.python.cup_lineups import CupLineups, apply_links, link_options
from web.python.tournament_file import previous_ranks
from web.python.world_cup_file import played, progress, restore, snapshot


class WorldCupSession:
    def __init__(self, fixture):
        self.fixture = fixture
        self.lineups = self.frozen = None
        self.groups = None
        self.custom_draw = False
        self.rules = None
        self.country_ids = {entry.name: entry.id for entry in fixture.catalogue.values()
                            if entry.kind == "country"}
        self.cup = None
        self.cup_id = 0
        self.pending = self.replaying = None

    def command_json(self, payload, *, report_file_errors=False):
        request = json.loads(payload)
        if not isinstance(request, dict):
            raise ValueError("Expected a World Cup command.")
        try:
            response = self._command(request)
        except ValueError as error:
            if not report_file_errors or request.get("action") not in ("preview", "restore"):
                raise
            response = {"fileError": str(error)}
        return json.dumps(response)

    def _setup(self, size, rules, mode, *, roster_factory=random_roster):
        if type(size) is not int or rules not in ("fifa", "canon") or mode not in ("mine", "temporary"):
            raise ValueError("Choose a World Cup size, ruleset and lineup mode.")
        names = {self.country_ids[name]: name for name in draw_world_cup(size)}
        if self.lineups:
            self.lineups.release()
        self.lineups = CupLineups(self.fixture, names)
        self.lineups.setup(mode, roster_factory=roster_factory)
        ids = list(names)
        self.groups = [ids[i:i + 4] for i in range(0, size, 4)]
        self.custom_draw = False
        self.rules = rules
        self.cup_id += 1

    def _draft(self):
        return {
            "cupId": self.cup_id, "stage": "draft", "mode": self.lineups.mode,
            "size": 4 * len(self.groups), "rules": self.rules,
            "lineups": self.lineups.draft(), "groups": self.groups,
        }

    def _update_draw(self, groups, links):
        """Validate all positions before removing links or generating any players."""
        if (not isinstance(groups, list) or len(groups) != len(self.groups)
                or any(not isinstance(group, list) or len(group) != 4 for group in groups)):
            raise ValueError("Keep four positions in each World Cup group.")
        names = {}
        used = set()
        for group in groups:
            for key in group:
                if key is None:
                    continue
                entry = self.fixture.catalogue.get(key) if isinstance(key, str) else None
                if not entry:
                    raise ValueError("Choose a team from the catalogue.")
                if entry.kind == "custom" and key not in self.lineups.links and (
                        not isinstance(links, list) or key not in links):
                    raise ValueError("Custom clubs must be linked from My Teams.")
                name = self.fixture._name_key(entry.name)
                if name in used:
                    raise ValueError("Each team can appear only once in the World Cup.")
                used.add(name)
                names[key] = entry.name
        self.lineups.reorder(names, links)
        if groups != self.groups:
            self.groups = groups
            self.custom_draw = True
            # A picker or confirmation opened on the old draw is now stale.
            self.cup_id += 1
        return self._draft()

    def _start(self):
        if any(None in group for group in self.groups):
            raise ValueError("Fill every group before starting the World Cup.")
        self.cup, self.frozen = self.lineups.start(fifa_style=self.rules == "fifa")
        self.groups = None
        return self._summary()

    def _fill(self, request):
        groups = [group.copy() for group in self.groups]
        if request["action"] == "randomise-group":
            number = request.get("group")
            if type(number) is not int or not 1 <= number <= len(groups):
                raise ValueError("Choose a group in this draw.")
            if any(groups[number - 1]) and request.get("confirmed") is not True:
                raise ValueError("Confirm before replacing a group.")
            groups[number - 1] = [None] * 4
            targets = [groups[number - 1]]
        else:
            targets = groups
        count = sum(group.count(None) for group in targets)
        if not count:
            return self._draft()
        retained = {self.lineups.names[key] for group in groups for key in group if key is not None}
        picks = iter(draw_replacements(4 * len(groups), count, retained, self.lineups.names.values()))
        for group in targets:
            for index, key in enumerate(group):
                if key is None:
                    group[index] = self.country_ids[next(picks)]
        return self._update_draw(groups, [])

    def _sync_clubs(self):
        # A renamed club keeps its ID. Removing it also removes its catalogue entry.
        for key in list(self.lineups.names):
            entry = self.fixture.catalogue.get(key)
            if entry:
                self.lineups.names[key] = entry.name
            else:
                del self.lineups.names[key]
                for group in self.groups:
                    if key in group:
                        group[group.index(key)] = None

    def _command(self, request):
        action = request.get("action")
        if action in ("preview", "restore"):
            return self._load_file(request)
        if action == "setup" or (action == "start" and "cupId" not in request):
            return self._new_cup(request)
        if self.lineups is None:
            raise ValueError("Set up a World Cup first.")
        if self.cup is None:
            self._sync_clubs()
        if action == "status":
            return self._summary() if self.cup else self._draft()
        return self._current_command(action, request)

    def _new_cup(self, request):
        if self.lineups:
            raise ValueError("Close the current World Cup first.")
        if request.get("linkedIds", []) != []:
            raise ValueError("Choose saved teams after the draw.")
        size, rules = request.get("size"), request.get("rules")
        if request["action"] == "start":
            # Direct simulations retain the CLI's numbered player labels.
            self._setup(size, rules, "temporary", roster_factory=create_random_team)
            return self._start()
        self._setup(size, rules, request.get("mode"))
        return self._draft()

    def _current_command(self, action, request):
        cup_id = request.get("cupId")
        if type(cup_id) is not int or cup_id != self.cup_id:
            raise ValueError("This request belongs to a different World Cup.")
        if self.pending is not None and action not in ("finish-watched", "lineups"):
            raise ValueError("Finish watching the current match first.")
        if self.replaying is not None and action not in ("end-replay", "lineups"):
            raise ValueError("Return to the World Cup before continuing.")
        if action == "discard":
            return self._discard(request.get("confirmed"))
        if self.cup is None:
            return self._draft_command(action, request)
        return self._live_command(action, request)

    def _discard(self, confirmed):
        if self.cup and self.cup.next_fixture and confirmed is not True:
            raise ValueError("Confirm before abandoning a live World Cup.")
        self.lineups.release()
        self.lineups = self.frozen = self.cup = self.rules = self.groups = None
        return {"cupId": self.cup_id, "lockedIds": []}

    def _draft_command(self, action, request):
        if action == "start":
            return self._start()
        if action == "update-draw":
            return self._update_draw(request.get("groups"), request.get("linkedIds", []))
        if action in ("fill-empty", "randomise-group"):
            return self._fill(request)
        if action == "redraw":
            if request.get("confirmed") is not True:
                raise ValueError("Confirm before replacing the draw.")
            self._setup(4 * len(self.groups), self.rules, self.lineups.mode)
            return self._draft()
        if action in ("choose", "edit"):
            change = self.lineups.change(request)
            return {**self._draft(), **change}
        raise ValueError("Start the World Cup before playing a fixture.")

    def _live_command(self, action, request):
        if action == "lineups":
            return {"cupId": self.cup_id, "mode": self.lineups.mode, "lineups": self.frozen}
        if action == "export":
            return {"snapshot": snapshot(self.cup, self.lineups.mode, self.frozen,
                                         custom_draw=self.custom_draw)}

        number = request.get("fixtureNumber")
        if type(number) is not int or number < 1:
            raise ValueError("Choose a valid fixture number.")
        if action in ("recording", "replay", "end-replay"):
            return self._recording_command(action, number)
        return self._play_fixture(action, number, request.get("confirmed"))

    def _recorded_result(self, number):
        """Fixture numbers continue across groups and knockout rounds."""
        index = number - 1
        for round_ in self.cup.rounds:
            if index < len(round_.results):
                return round_.results[index]
            index -= len(round_.results)
        raise ValueError("This fixture has not been played.")

    def _recording_command(self, action, number):
        if action == "end-replay":
            if self.replaying != number:
                raise ValueError("This replay is not active.")
            self.replaying = None
            return {"cupId": self.cup_id}

        result = self._recorded_result(number)
        if action == "replay":
            self.replaying = number
        return {"cupId": self.cup_id, "fixtureNumber": number, "recording": result.to_dict()}

    def _play_fixture(self, action, number, confirmed):
        if not self.cup.next_fixture or number != played(self.cup) + 1:
            raise ValueError("Only the next scheduled fixture can be played.")
        if action == "watch-next":
            self.pending = self.cup.generate_next_result()
            return {"cupId": self.cup_id, "fixtureNumber": number, "recording": self.pending.to_dict()}
        if action == "finish-watched":
            if self.pending is None:
                raise ValueError("There is no match awaiting full time.")
            # Only the worker's original result can change the table or bracket.
            self.cup.record_result(self.pending)
            self.pending = None
        else:
            self._simulate(action, confirmed)
        if not self.cup.next_fixture:
            self.lineups.unlock()
        return self._summary()

    def _simulate(self, action, confirmed):
        if action == "simulate-next":
            self.cup.simulate_next()
        elif action == "simulate-round":
            self.cup.simulate_round()
        elif action == "simulate-groups" and self.cup.stage == "groups":
            self.cup.simulate_group_stage()
        elif action == "finish-cup":
            if confirmed is not True:
                raise ValueError("Confirm before simulating the remaining fixtures.")
            self.cup.simulate_remaining()
        else:
            raise ValueError("Invalid action for this World Cup stage.")

    def _load_file(self, request):
        if self.pending is not None or self.replaying is not None:
            raise ValueError("Return to the World Cup before importing a tournament.")
        data = request.get("snapshot")
        candidate = restore(data, self.fixture)
        lineups = data["lineups"]
        options, local = link_options(self.fixture, lineups)
        if request["action"] == "preview":
            return {"preview": {**progress(candidate), "mode": data["mode"],
                                "lineups": lineups, "linkOptions": options, "localIds": local}}

        active_id = self.cup_id if self.lineups else None
        links, changes = apply_links(self.fixture, request, options, active_id)
        # A replacement draw can have a completely different set of teams.
        if self.lineups:
            self.lineups.release()
        self.lineups = CupLineups(self.fixture, {slot["id"]: slot["name"] for slot in lineups})
        self.lineups.restore(data["mode"], links.values() if candidate.next_fixture else ())
        self.cup_id += 1
        self.groups = None
        self.custom_draw = data.get("draw") == "custom"
        self.cup, self.frozen, self.rules = candidate, lineups, data["rules"]
        return {**self._summary(), "mode": self.lineups.mode, "lineups": lineups,
                "selectedIds": sorted(links), **changes}

    def _summary(self):
        return {"cupId": self.cup_id, "lockedIds": self.lineups.locked_ids,
                "previousRanks": previous_ranks(self.cup), **progress(self.cup)}
