import json
import random
import unittest
from itertools import combinations

from engine.catalogue import HOUSE_NAMES
from web.python.house_cup import HouseCupSession


class HouseCupSessionTests(unittest.TestCase):
    def setUp(self):
        state = random.getstate()
        self.addCleanup(random.setstate, state)
        self.session = HouseCupSession()
        self.assertEqual(random.getstate(), state)

    def command(self, action, **fields):
        return json.loads(self.session.command_json(json.dumps(dict(action=action, **fields))))

    def test_schedule_and_recordings_through_full_time(self):
        cup = self.command("start")
        pairs = [frozenset((f["team1"], f["team2"])) for f in cup["schedule"]]
        self.assertCountEqual(pairs, map(frozenset, combinations(HOUSE_NAMES, 2)))
        self.assertEqual([row["name"] for row in cup["standings"]], list(HOUSE_NAMES))
        recordings = []
        for number in range(1, 7):
            self.assertEqual(cup["nextFixture"], cup["schedule"][number - 1])
            self.assertIsNone(cup["champion"])
            self.assertTrue(all(f["score"] is None for f in cup["schedule"][number - 1:]))
            request = dict(cupId=cup["cupId"], fixtureNumber=number)
            cup = self.command("simulate-next", **request)
            self.assertNotIn("events", json.dumps(cup))
            self.assertEqual(sum(row["points"] for row in cup["standings"]), number)
            fixture = cup["schedule"][number - 1]
            report = self.command("recording", **request)["recording"]
            self.assertEqual([report["team1"], report["team2"]], [fixture["team1"], fixture["team2"]])
            self.assertEqual(report["events"][-1]["score"], fixture["score"])
            recordings.append(report)

        self.assertIsNone(cup["nextFixture"])
        self.assertEqual(cup["champion"], cup["standings"][0]["name"])
        state = random.getstate()
        for number, report in enumerate(recordings, 1):
            replay = self.command("recording", cupId=cup["cupId"], fixtureNumber=number)
            self.assertEqual(replay["recording"], report)
        with self.assertRaises(ValueError):
            self.command("simulate-next", cupId=cup["cupId"], fixtureNumber=7)
        self.assertEqual(self.command("status"), cup)
        self.assertEqual(random.getstate(), state)

        new_cup = self.command("start")
        self.assertNotEqual(cup["cupId"], new_cup["cupId"])
        for action in ("simulate-next", "recording"):
            with self.assertRaises(ValueError):
                self.command(action, cupId=cup["cupId"], fixtureNumber=1)
        self.assertEqual(self.command("status"), new_cup)

    def test_invalid_commands_and_duplicate_advances_leave_cup_and_rng_untouched(self):
        with self.assertRaises(ValueError):
            self.command("status")
        cup_id = self.command("start")["cupId"]
        state = random.getstate()
        for fields in ({"cupId": True, "fixtureNumber": 1}, {"fixtureNumber": 1},
                       {"cupId": cup_id}, {"cupId": cup_id, "fixtureNumber": True}):
            with self.assertRaises(ValueError):
                self.command("simulate-next", **fields)
        self.assertEqual(random.getstate(), state)
        cup = self.command("simulate-next", cupId=cup_id, fixtureNumber=1)
        state = random.getstate()
        for action, numbers in (("simulate-next", [1, 3, 0, "2", 2.0, None]),
                                ("recording", [0, -1, 2, "1", True, None]),
                                ("start", [1]), ("unknown", [1])):
            for number in numbers:
                with self.subTest(action=action, number=number), self.assertRaises(ValueError):
                    self.command(action, cupId=cup_id, fixtureNumber=number)
        self.assertEqual(self.command("status"), cup)
        self.assertEqual(random.getstate(), state)
