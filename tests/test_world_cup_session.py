import json
import random
import unittest

from engine.tournaments import Tournament, knockout_winner, ranked_names
from web.python.bridge import MatchSetup
from web.python.world_cup import WorldCupSession


class WorldCupSessionTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        self.fixture = MatchSetup()
        self.session = WorldCupSession(self.fixture)

    def send(self, action, **fields):
        return json.loads(self.session.command_json(json.dumps(dict(action=action, **fields))))

    def test_all_formats_match_native_play_and_keep_recordings_separate(self):
        exhibition = self.fixture.setup_json()
        for size in (16, 32, 64):
            for rules in ("fifa", "cannon"):
                with self.subTest(size=size, rules=rules):
                    random.seed(123)
                    native = Tournament.world_cup(size, fifa_style=rules == "fifa")
                    native.simulate_remaining()
                    expected_state = random.getstate()

                    random.seed(123)
                    cup = self.send("start", size=size, rules=rules)
                    cup_id = cup["cupId"]
                    self.assertEqual(cup["nextFixture"]["fixtureNumber"], 1)
                    self.assertEqual(cup["groupTimeLimit"], 240 if rules == "cannon" else None)
                    lineups = self.send("lineups", cupId=cup_id)["lineups"]
                    self.assertEqual([self.fixture.catalogue[row["id"]].name for row in lineups],
                                     list(native.teams))
                    self.assertEqual([row["players"] for row in lineups],
                                     [team.to_dict()["players"] for team in native.teams.values()])
                    for action, played in (("simulate-next", 1), ("simulate-round", 6),
                                           ("simulate-groups", 6 * (size // 4))):
                        cup = self.send(action, cupId=cup_id, fixtureNumber=cup["played"] + 1)
                        self.assertEqual(cup["played"], played)
                        self.assertEqual(cup["nextFixture"]["fixtureNumber"], played + 1)
                        self.assertEqual(cup["currentRound"], played // 6 + 1)
                        self.assertEqual(bool(cup["rounds"][0]["qualifiers"]), played >= 6)
                    self.assertEqual(cup["stage"], "knockout")
                    self.assertIsNone(cup["rounds"][-1]["fixtures"][0]["score"])
                    cup = self.send("simulate-round", cupId=cup_id, fixtureNumber=cup["played"] + 1)
                    self.assertEqual(cup["currentRound"], size // 4 + 2)
                    cup = self.send("finish-cup", cupId=cup_id, fixtureNumber=cup["played"] + 1,
                                    confirmed=True)
                    self.assertEqual(cup["champion"], native.champion)
                    self.assertEqual(cup["stage"], "complete")
                    self.assertIsNone(cup["currentRound"])
                    self.assertIsNone(cup["nextFixture"])
                    self.assertEqual(cup["played"], cup["totalFixtures"])
                    self.assertNotIn('"events"', json.dumps(cup))
                    self.assertNotIn('"players"', json.dumps(cup))
                    self.assertEqual(len(cup["rounds"]), len(native.rounds))
                    for actual, expected in zip(cup["rounds"], native.rounds):
                        self.assertEqual(actual["title"], expected.title)
                        if expected.standings:
                            ranking = ranked_names(expected.standings)
                            self.assertEqual(actual["qualifiers"], ranking[:2 if rules == "fifa" else 1])
                            self.assertEqual(actual["standings"], [
                                dict(name=name, **expected.standings[name]) for name in ranking
                            ])
                        self.assertEqual(len(actual["fixtures"]), len(expected.results))
                        for game, result in zip(actual["fixtures"], expected.results):
                            self.assertEqual((game["team1"], game["team2"]), (result.team1, result.team2))
                            self.assertEqual(game["score"], [result.team1_score, result.team2_score])
                            if expected.standings is None:
                                self.assertEqual(game["winner"], knockout_winner(result))
                        last = actual["fixtures"][-1]["fixtureNumber"]
                        report = self.send("recording", cupId=cup_id, fixtureNumber=last)
                        self.assertEqual(report["recording"], json.loads(json.dumps(expected.results[-1].to_dict())))
                    self.assertEqual(random.getstate(), expected_state)
                    self.send("discard", cupId=cup_id)
        self.assertEqual(self.fixture.setup_json(), exhibition)
        self.assertFalse(self.fixture.rosters)

    def test_invalid_or_stale_commands_cannot_advance_or_replace_a_cup(self):
        for size, rules in [(4, "fifa"), (16.0, "cannon"), (16, "other")]:
            with self.assertRaises(ValueError):
                self.send("start", size=size, rules=rules)
        cup = self.send("start", size=16, rules="cannon")
        state = random.getstate()
        for action, number in [("simulate-next", True), ("simulate-round", 2), ("recording", 1),
                               ("finish-cup", 1), ("discard", 1), ("unknown", 1)]:
            with self.assertRaises(ValueError):
                self.send(action, cupId=cup["cupId"], fixtureNumber=number)
        with self.assertRaises(ValueError):
            self.send("start", size=32, rules="fifa")
        self.assertEqual(self.send("status"), cup)
        self.assertEqual(random.getstate(), state)
        self.send("discard", cupId=cup["cupId"], confirmed=True)
        new = self.send("start", size=16, rules="cannon")
        with self.assertRaises(ValueError):
            self.send("simulate-next", cupId=cup["cupId"], fixtureNumber=1)
        knockout = self.send("simulate-groups", cupId=new["cupId"], fixtureNumber=1)
        with self.assertRaises(ValueError):
            self.send("simulate-next", cupId=new["cupId"], fixtureNumber=1)
        with self.assertRaises(ValueError):
            self.send("simulate-groups", cupId=new["cupId"], fixtureNumber=25)
        self.assertEqual(self.send("status"), knockout)
