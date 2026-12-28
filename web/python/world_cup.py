"""Run a World Cup in the browser worker, keeping match recordings in Python."""

import json

from engine.tournaments import SCHEDULE_INDICES, Tournament, knockout_winner, ranked_names


class WorldCupSession:
    def __init__(self, fixture):
        self.country_ids = {entry.name: entry.id for entry in fixture.catalogue.values()
                            if entry.kind == "country"}
        self.cup = None
        self.cup_id = 0

    def command_json(self, payload):
        request = json.loads(payload)
        if not isinstance(request, dict):
            raise ValueError("Expected a World Cup command.")
        return json.dumps(self._command(request))

    def _command(self, request):
        action = request.get("action")
        if action == "start":
            if self.cup is not None:
                raise ValueError("Close the current World Cup first.")
            size, rules = request.get("size"), request.get("rules")
            if type(size) is not int or rules not in ("fifa", "cannon"):
                raise ValueError("Choose a World Cup size and ruleset.")
            self.cup = Tournament.world_cup(size, fifa_style=rules == "fifa")
            self.cup_id += 1
            return self._summary()
        if self.cup is None:
            raise ValueError("Start a World Cup first.")
        if action == "status":
            return self._summary()
        cup_id = request.get("cupId")
        if type(cup_id) is not int or cup_id != self.cup_id:
            raise ValueError("This request belongs to a different World Cup.")
        if action == "discard":
            if self.cup.next_fixture and request.get("confirmed") is not True:
                raise ValueError("Confirm before abandoning a live World Cup.")
            self.cup = None
            return {"cupId": cup_id}
        if action == "lineups":
            return {"cupId": cup_id, "lineups": [
                {"id": self.country_ids[name], **team.to_dict()}
                for name, team in self.cup.teams.items()
            ]}

        number = request.get("fixtureNumber")
        if type(number) is not int or number < 1:
            raise ValueError("Choose a valid fixture number.")
        if action == "recording":
            index = number - 1
            for round_ in self.cup.rounds:
                if index < len(round_.results):
                    return {"cupId": cup_id, "fixtureNumber": number,
                            "recording": round_.results[index].to_dict()}
                index -= len(round_.results)
            raise ValueError("This fixture has not been played.")

        if not self.cup.next_fixture or number != self._played() + 1:
            raise ValueError("Only the next scheduled fixture can be played.")
        if action == "simulate-next":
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
            "rules": "fifa" if cup.fifa_style else "cannon",
            "groupTimeLimit": cup.group_time_limit, "qualifiersPerGroup": places,
            "stage": cup.stage, "currentRound": current, "rounds": rounds,
            "played": self._played(), "totalFixtures": groups * (len(SCHEDULE_INDICES) + places) - 1,
            "nextFixture": next_fixture, "champion": cup.champion,
        }
