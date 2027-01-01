"""Compare watched, resumed and replayed cups with uninterrupted v2.1.1 runs."""

import random

from tests.release_reference import (
    CUP_CASES, CUP_SEED, RELEASE, ROOT, command, random_state_digest, read_cups, start_cup,
)
from tests.snapshots import SnapshotTestCase
from web.python.bridge import MatchSetup


class TournamentBaselineTests(SnapshotTestCase):
    @classmethod
    def setUpClass(cls):
        cls.cups = read_cups()

    def test_reference_covers_all_formats_through_the_final(self):
        self.assertCountEqual(self.cups, CUP_CASES)
        for case, cup in self.cups.items():
            with self.subTest(case=case):
                self.assertEqual(cup["release"], RELEASE)
                self.assertEqual(cup["seed"], CUP_SEED)
                steps = cup["checkpoints"]
                if case == "house":
                    expected = [0, 1, 2, 3, 6]
                else:
                    size = len(cup["lineups"])
                    groups = size * 3 // 2
                    qualifiers = size // (4 if case.endswith("-canon") else 2)
                    expected = [0, 1, groups, groups + 1, groups + qualifiers - 1]
                self.assertEqual([step["played"] for step in steps], expected)
                self.assertEqual(len(cup["results"]), expected[-1])
                self.assertIsNone(steps[-1]["snapshot"]["nextFixture"])
                self.assertTrue(steps[-1]["snapshot"]["champion"])

    def advance(self, session, action, played, results):
        fields = dict(cupId=session.cup_id, fixtureNumber=played + 1)
        if action == "simulate-next":
            watched = command(session, "watch-next", **fields)
            self.assert_snapshot(results[played], watched["recording"], f"watch[{played}]")
            command(session, "finish-watched", **fields)
        else:
            command(session, action, confirmed=True, **fields)

    def check_export(self, session, expected, step, path):
        saved = command(session, "export", cupId=session.cup_id)["snapshot"]
        self.assert_snapshot(expected, saved, path)
        self.assertEqual(step["random_state_sha256"], random_state_digest(), f"{path} random state")

    def check_cup(self, case, cup):
        # Prepare a separate collection before the seeded cup consumes any draws.
        target = MatchSetup()
        session = start_cup(ROOT, case)
        played = 0
        for step in cup["checkpoints"]:
            if step["action"]:
                self.advance(session, step["action"], played, cup["results"])
            played = step["played"]
            path = f"after {played} matches"
            expected = dict(step["snapshot"], lineups=cup["lineups"], results=cup["results"][:played])
            self.check_export(session, expected, step, f"{path} export")

            # Resume the original release file, even at kickoff and after the final.
            session = type(session)(target)
            command(session, "preview", snapshot=expected)
            command(session, "restore", snapshot=expected)
            self.check_export(session, expected, step, f"{path} restore")
            if played:
                fields = dict(cupId=session.cup_id, fixtureNumber=played)
                replay = command(session, "replay", **fields)
                self.assert_snapshot(expected["results"][-1], replay["recording"], f"{path} replay")
                command(session, "end-replay", **fields)
                self.check_export(session, expected, step, f"{path} after replay")

    def test_progress_restores_and_replays_match_the_release(self):
        self.addCleanup(random.setstate, random.getstate())
        for case in CUP_CASES:
            with self.subTest(case=case):
                self.check_cup(case, self.cups[case])
