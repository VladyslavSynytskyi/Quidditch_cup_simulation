"""Compare the current match engine with reports captured from v2.1.1."""

import json
import random
import unittest
from copy import deepcopy

from engine.simulation import simulate_match_detailed
from models import Team
from tests.match_reference import CASES, REFERENCE, RELEASE, ROOT, random_state_digest


class MatchBaselineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference = json.loads(REFERENCE.read_text(encoding="utf-8"))

    def test_reference_covers_the_release_cases(self):
        self.assertEqual(self.reference["release"], RELEASE)
        rosters = json.loads((ROOT / "DenSKo.json").read_text(encoding="utf-8"))
        self.assertEqual(self.reference["rosters"], rosters)
        pairs = self.reference["pairs"]
        self.assertEqual([(p["seed"], p["time_limit"]) for p in pairs], list(CASES))
        for pair in pairs:
            self.assertEqual(len(pair["games"]), 2)

    def assert_snapshot(self, expected, actual, path):
        """Stop at the first differing field, even in a long event stream."""
        self.assertIs(type(actual), type(expected), path)
        if isinstance(expected, dict):
            self.assertEqual(expected.keys(), actual.keys(), path)
            for key, value in expected.items():
                self.assert_snapshot(value, actual[key], f"{path}.{key}")
        elif isinstance(expected, list):
            for index, (left, right) in enumerate(zip(expected, actual)):
                self.assert_snapshot(left, right, f"{path}[{index}]")
            self.assertEqual(len(expected), len(actual), f"{path} length")
        else:
            self.assertEqual(expected, actual, path)

    def test_matches_and_consecutive_rematches(self):
        self.addCleanup(random.setstate, random.getstate())
        for pair in self.reference["pairs"]:
            seed, limit = pair["seed"], pair["time_limit"]
            with self.subTest(seed=seed, time_limit=limit):
                rosters = deepcopy(self.reference["rosters"])
                teams = [Team.from_dict(roster) for roster in rosters]
                random.seed(seed)
                for number, game in enumerate(pair["games"], 1):
                    result = simulate_match_detailed(*teams, time_limit=limit)
                    state = random_state_digest()
                    # The JSON contract represents score tuples as arrays.
                    actual = json.loads(json.dumps(result.to_dict()))
                    self.assert_snapshot(game["result"], actual, f"game {number}")
                    self.assertEqual(game["random_state_sha256"], state, f"game {number} random state")
                    self.assert_snapshot(self.reference["rosters"], [t.to_dict() for t in teams],
                                         f"game {number} input rosters")
