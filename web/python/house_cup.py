"""House Cup commands for the browser worker."""

import json

from engine.catalogue import HOUSE_NAMES
from engine.tournaments import Tournament, ranked_names
from web.python.bridge import random_roster


class HouseCupSession:
    """Keep tournament progress separate from the exhibition fixture."""

    def __init__(self):
        self.cup = None
        self.cup_id = 0

    def command_json(self, payload):
        request = json.loads(payload)
        if not isinstance(request, dict):
            raise ValueError("Expected a House Cup command.")
        action = request.get("action")
        if action == "start":
            if self.cup and self.cup.next_fixture:
                raise ValueError("A House Cup is already in progress.")
            self.cup = Tournament({name: random_roster(name) for name in HOUSE_NAMES})
            self.cup_id += 1
        elif self.cup is None:
            raise ValueError("Start a House Cup first.")
        elif action in ("simulate-next", "recording"):
            # A delayed click must match both the cup and the one-based fixture.
            cup_id = request.get("cupId")
            number = request.get("fixtureNumber")
            if type(cup_id) is not int or cup_id != self.cup_id:
                raise ValueError("This request belongs to a different cup.")
            if type(number) is not int or number < 1:
                raise ValueError("Choose a valid fixture number.")
            results = self.cup.rounds[0].results
            if action == "recording":
                if number > len(results):
                    raise ValueError("This fixture has not been played.")
                return json.dumps({"cupId": cup_id, "fixtureNumber": number,
                                   "recording": results[number - 1].to_dict()})
            if not self.cup.next_fixture or number != len(results) + 1:
                raise ValueError("Only the next scheduled fixture can be played.")
            self.cup.simulate_next()
        elif action != "status":
            raise ValueError("Unknown House Cup command.")
        return json.dumps(self._summary())

    def _summary(self):
        # The single group remains available after current_round becomes None.
        group = self.cup.rounds[0]
        schedule = []
        for number, (home, away) in enumerate(group.fixtures, 1):
            score = None
            if number <= len(group.results):
                result = group.results[number - 1]
                score = [result.team1_score, result.team2_score]
            schedule.append({"fixtureNumber": number, "team1": home, "team2": away, "score": score})
        return {
            "cupId": self.cup_id,
            "schedule": schedule,
            "nextFixture": schedule[len(group.results)] if self.cup.next_fixture else None,
            "standings": [{"name": name, **group.standings[name]} for name in ranked_names(group.standings)],
            "champion": self.cup.champion,
        }
