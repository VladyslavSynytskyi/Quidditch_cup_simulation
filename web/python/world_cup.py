"""Run a World Cup in the browser worker, keeping match recordings in Python."""

import json

from engine.tournaments import SCHEDULE_INDICES, draw_world_cup, knockout_winner, ranked_names
from models import create_random_team
from web.python.bridge import random_roster
from web.python.cup_lineups import CupLineups


class WorldCupSession:
    def __init__(self, fixture):
        self.fixture = fixture
        self.lineups = self.frozen = None
        self.rules = None
        self.country_ids = {entry.name: entry.id for entry in fixture.catalogue.values()
                            if entry.kind == "country"}
        self.cup = None
        self.cup_id = 0
        self.pending = self.replaying = None

    def command_json(self, payload):
        request = json.loads(payload)
        if not isinstance(request, dict):
            raise ValueError("Expected a World Cup command.")
        return json.dumps(self._command(request))

    def _setup(self, size, rules, mode, *, roster_factory=random_roster):
        if type(size) is not int or rules not in ("fifa", "canon") or mode not in ("mine", "temporary"):
            raise ValueError("Choose a World Cup size, ruleset and lineup mode.")
        names = {self.country_ids[name]: name for name in draw_world_cup(size)}
        if self.lineups:
            self.lineups.release()
        self.lineups = CupLineups(self.fixture, names)
        self.lineups.setup(mode, roster_factory=roster_factory)
        self.rules = rules
        self.cup_id += 1

    def _draft(self):
        slots = self.lineups.draft()
        ids = list(self.lineups.names)
        return {
            "cupId": self.cup_id, "stage": "draft", "mode": self.lineups.mode,
            "size": len(ids), "rules": self.rules, "lineups": slots,
            "groups": [ids[i:i + 4] for i in range(0, len(ids), 4)],
        }

    def _start(self):
        self.cup, self.frozen = self.lineups.start(fifa_style=self.rules == "fifa")
        return self._summary()

    def _command(self, request):
        action = request.get("action")
        if action == "setup" or (action == "start" and "cupId" not in request):
            if self.lineups:
                raise ValueError("Close the current World Cup first.")
            if request.get("linkedIds", []) != []:
                raise ValueError("Choose saved teams after the draw.")
            if action == "start":
                # Direct simulations retain the CLI's numbered player labels.
                self._setup(request.get("size"), request.get("rules"), "temporary",
                            roster_factory=create_random_team)
                return self._start()
            self._setup(request.get("size"), request.get("rules"), request.get("mode"))
            return self._draft()
        if self.lineups is None:
            raise ValueError("Set up a World Cup first.")
        if action == "status":
            return self._summary() if self.cup else self._draft()
        cup_id = request.get("cupId")
        if type(cup_id) is not int or cup_id != self.cup_id:
            raise ValueError("This request belongs to a different World Cup.")
        if self.pending is not None and action not in ("finish-watched", "lineups"):
            raise ValueError("Finish watching the current match first.")
        if self.replaying is not None and action not in ("end-replay", "lineups"):
            raise ValueError("Return to the World Cup before continuing.")
        if action == "discard":
            if self.cup and self.cup.next_fixture and request.get("confirmed") is not True:
                raise ValueError("Confirm before abandoning a live World Cup.")
            self.lineups.release()
            self.lineups = self.frozen = self.cup = self.rules = None
            return {"cupId": cup_id, "lockedIds": []}
        if not self.cup:
            if action == "start":
                return self._start()
            if action == "redraw":
                if request.get("confirmed") is not True:
                    raise ValueError("Confirm before replacing the draw.")
                self._setup(len(self.lineups.names), self.rules, self.lineups.mode)
                return self._draft()
            if action in ("choose", "edit"):
                change = self.lineups.change(request)
                return {**self._draft(), **change}
            raise ValueError("Start the World Cup before playing a fixture.")
        if action == "lineups":
            return {"cupId": cup_id, "mode": self.lineups.mode, "lineups": self.frozen}

        number = request.get("fixtureNumber")
        if type(number) is not int or number < 1:
            raise ValueError("Choose a valid fixture number.")
        if action == "end-replay":
            if self.replaying != number:
                raise ValueError("This replay is not active.")
            self.replaying = None
            return {"cupId": cup_id}
        if action in ("recording", "replay"):
            index = number - 1
            for round_ in self.cup.rounds:
                if index < len(round_.results):
                    if action == "replay":
                        self.replaying = number
                    return {"cupId": cup_id, "fixtureNumber": number,
                            "recording": round_.results[index].to_dict()}
                index -= len(round_.results)
            raise ValueError("This fixture has not been played.")

        if not self.cup.next_fixture or number != self._played() + 1:
            raise ValueError("Only the next scheduled fixture can be played.")
        if action == "watch-next":
            self.pending = self.cup.generate_next_result()
            return {"cupId": cup_id, "fixtureNumber": number, "recording": self.pending.to_dict()}
        if action == "finish-watched":
            if self.pending is None:
                raise ValueError("There is no match awaiting full time.")
            # Only the worker's original result can change the table or bracket.
            self.cup.record_result(self.pending)
            self.pending = None
        elif action == "simulate-next":
            self.cup.simulate_next()
        elif action == "simulate-round":
            self.cup.simulate_round()
        elif action == "simulate-groups" and self.cup.stage == "groups":
            self.cup.simulate_group_stage()
        elif action == "finish-cup":
            if request.get("confirmed") is not True:
                raise ValueError("Confirm before simulating the remaining fixtures.")
            self.cup.simulate_remaining()
        else:
            raise ValueError("Invalid action for this World Cup stage.")
        if not self.cup.next_fixture:
            self.lineups.unlock()
        return self._summary()

    def _played(self):
        return sum(len(round_.results) for round_ in self.cup.rounds)

    def _summary(self):
        cup = self.cup
        groups = len(cup.teams) // 4
        places = 2 if cup.fifa_style else 1
        rounds = []
        current = next_fixture = None
        number = 0
        for position, round_ in enumerate(cup.rounds, 1):
            fixtures = []
            for index, (home, away) in enumerate(round_.fixtures):
                number += 1
                game = {"fixtureNumber": number, "team1": home, "team2": away, "score": None}
                if index < len(round_.results):
                    result = round_.results[index]
                    game.update(score=[result.team1_score, result.team2_score],
                                catcher=result.snitch_catcher, duration=result.duration)
                    if round_.standings is None:
                        game["winner"] = knockout_winner(result)
                elif round_ is cup.current_round and index == len(round_.results):
                    current, next_fixture = position, game
                fixtures.append(game)
            summary = {"roundNumber": position, "title": round_.title, "fixtures": fixtures}
            if round_.standings is not None:
                ranking = ranked_names(round_.standings)
                summary["standings"] = [dict(name=name, **round_.standings[name]) for name in ranking]
                summary["qualifiers"] = ranking[:places] if round_.next_fixture is None else []
            rounds.append(summary)

        return {
            "cupId": self.cup_id, "size": len(cup.teams),
            "rules": self.rules, "lockedIds": self.lineups.locked_ids,
            "groupTimeLimit": cup.group_time_limit, "qualifiersPerGroup": places,
            "stage": cup.stage, "currentRound": current, "rounds": rounds,
            "played": self._played(), "totalFixtures": groups * (len(SCHEDULE_INDICES) + places) - 1,
            "nextFixture": next_fixture, "champion": cup.champion,
        }
