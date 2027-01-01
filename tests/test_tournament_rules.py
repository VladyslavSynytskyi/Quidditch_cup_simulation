"""Tournament decisions at the public engine boundary, before and after refactoring."""

import random
import unittest

from engine.tournaments import (
    Tournament, draw_replacements, draw_world_cup, init_results_table, ranked_names, update_standings,
)
from models import create_random_team
from results import MatchResult, MatchStatistics
from tests.release_reference import random_state_digest


def drawn_result(fixture, score=150):
    home, away = fixture
    # A scoreless draw runs to the Canon limit. The other draws end with a catch.
    catcher, duration = (home, 60) if score else (None, 240)
    return MatchResult(home, away, score, score, catcher, duration,
                       MatchStatistics(), MatchStatistics(), [], [])


class TournamentRuleTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(49)

    def test_partial_redraw_preserves_release_order_and_next_random_state(self):
        # v2.1.1, with no lineup generation between the draw and replacing Group 1.
        original = draw_world_cup(16)
        self.assertEqual(original[:4], ["Colombia", "China", "Bolivia", "Nicaragua"])
        picks = draw_replacements(16, 4, retained=set(original[4:]), excluded=original)
        self.assertEqual(picks, ["Brazil", "Iran", "Argentina", "United States"])
        self.assertEqual(random_state_digest(),
                         "96a9548836ee824dff3f2aac37cb88c9ba49b6dc3a7bf751be619d69f2053333")

    def test_impossible_redraw_fails_before_using_randomness(self):
        state = random.getstate()
        with self.assertRaisesRegex(ValueError, "Not enough unused countries"):
            draw_replacements(16, 17, retained=())
        self.assertEqual(random.getstate(), state)

    def test_losing_catcher_still_gets_canon_catch_and_time(self):
        table = init_results_table(["A", "B"], fifa_style=False)
        result = MatchResult("A", "B", 160, 150, "B", 73, MatchStatistics(), MatchStatistics(), [], [])
        update_standings(table, result, fifa_style=False)
        self.assertEqual(table["A"]["points"], 2)
        self.assertEqual(table["A"]["snitches caught"], 0)
        self.assertEqual(table["B"], {
            "points": 0, "scored": 150, "conceded": 160, "diff": -10,
            "snitches caught": 1, "total snitch catching time": 73,
        })

    def test_scored_points_break_a_tie_before_draw_order(self):
        table = init_results_table(["C", "B", "A"])
        for fixture, score in [(("C", "B"), 150), (("B", "A"), 160), (("A", "C"), 150)]:
            update_standings(table, drawn_result(fixture, score), fifa_style=True)
        self.assertEqual(ranked_names(table), ["B", "A", "C"])

    def test_fully_tied_groups_seed_the_bracket_in_draw_order(self):
        # Reverse alphabetical order makes a fallback to sorting by name visible.
        teams = {name: create_random_team(name) for name in "PONMLKJIHGFEDCBA"}
        for standard, pairs in (
            (True, [("P", "K"), ("H", "C"), ("L", "O"), ("D", "G")]),
            (False, [("P", "D"), ("L", "H")]),
        ):
            with self.subTest(standard=standard):
                cup = Tournament(teams, fifa_style=standard)
                state = random.getstate()
                for _ in range(24):
                    self.assertEqual(cup.stage, "groups")
                    cup.record_result(drawn_result(cup.next_fixture, score=150 if standard else 0))
                self.assertEqual(cup.stage, "knockout")
                self.assertEqual(cup.current_round.fixtures, pairs)
                self.assertEqual(cup.current_round.results, [])
                self.assertEqual(random.getstate(), state)

    def test_out_of_order_result_leaves_the_schedule_and_table_untouched(self):
        cup = Tournament.house_cup()
        first, second = cup.current_round.fixtures[:2]
        before = cup.to_dict()
        state = random.getstate()
        with self.assertRaises(ValueError):
            cup.record_result(drawn_result(second))
        self.assertEqual(cup.to_dict(), before)
        cup.record_result(drawn_result(first))
        self.assertEqual(cup.next_fixture, second)
        self.assertEqual(random.getstate(), state)
