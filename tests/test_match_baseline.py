"""Compare the current match engine with reports captured from v2.1.1."""

import json
import random
from copy import deepcopy

from engine.simulation import simulate_match_detailed
from models import Team
from tests.release_reference import CASES, MATCHES, RELEASE, ROOT, random_state_digest
from tests.snapshots import SnapshotTestCase


class MatchBaselineTests(SnapshotTestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference = json.loads(MATCHES.read_text(encoding="utf-8"))

    def test_reference_covers_the_release_cases(self):
        self.assertEqual(self.reference["release"], RELEASE)
        rosters = json.loads((ROOT / "DenSKo.json").read_text(encoding="utf-8"))
        self.assertEqual(self.reference["rosters"], rosters)
        pairs = self.reference["pairs"]
        self.assertEqual([(p["seed"], p["time_limit"]) for p in pairs], list(CASES))
        for pair in pairs:
            self.assertEqual(len(pair["games"]), 2)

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
