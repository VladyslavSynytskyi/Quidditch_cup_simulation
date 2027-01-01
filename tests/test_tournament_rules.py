"""Tournament decisions at the public engine boundary, before and after refactoring."""

import random
import tempfile
import unittest
from pathlib import Path

from engine.tournaments import (
    Tournament, build_ranked_pairs, draw_replacements, draw_world_cup, get_bracket_order,
    get_team_allocation, init_results_table, pick_random_teams_by_continent, ranked_names,
    update_standings,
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

    def test_regional_allocations_preserve_draw_order_and_rounding(self):
        regions = ["Oceania", "North America", "South America", "Africa", "Asia", "Europe"]
        for size, counts in ((16, [1, 1, 2, 2, 4, 6]), (32, [2, 3, 3, 4, 8, 12]),
                             (64, [3, 5, 6, 8, 16, 26])):
            with self.subTest(size=size):
                self.assertEqual(list(get_team_allocation(size).items()), list(zip(regions, counts)))

    def test_sparse_custom_draw_retries_duplicates_and_skips_invalid_weights(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "small.csv"
            path.write_text("Country/Territory,Continent,Population\n"
                            "East,Asia,3\nWest,Asia,7\nInvalid,Asia,bad\nZero,Asia,0\n"
                            "North,Europe,1\nSouth,Europe,1\n", encoding="utf-8")
            # In v2.1.1 West is drawn three times before East. Only the first pick counts.
            random.seed(0)
            self.assertEqual(pick_random_teams_by_continent(16, path), ["West", "East", "South", "North"])
            self.assertEqual(random.random(), 0.7837985890347726)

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

    def test_canon_ties_use_catch_count_then_total_time_before_score_difference(self):
        table = init_results_table(["D", "C", "A", "B"], fifa_style=False)
        # A, B and C draw against each other and beat D without a margin bonus.
        games = [
            ("A", "B", 150, 150, "A", 100),
            ("C", "D", 200, 150, "C", 40),
            ("D", "B", 150, 160, "B", 90),
            ("A", "C", 150, 150, "A", 80),
            ("C", "B", 150, 150, "B", 50),
            ("A", "D", 170, 150, "D", 30),
        ]
        for game in games:
            result = MatchResult(*game, MatchStatistics(), MatchStatistics(), [], [])
            update_standings(table, result, fifa_style=False)
        self.assertEqual([table[name]["points"] for name in "ABCD"], [4, 4, 4, 0])
        self.assertEqual(table["A"]["total snitch catching time"], 180)
        self.assertEqual(table["B"]["total snitch catching time"], 140)
        self.assertEqual(ranked_names(table), ["B", "A", "C", "D"])

    def test_away_win_applies_only_the_highest_eligible_margin_bonus(self):
        for margin, canon_points in ((50, 2), (60, 3), (100, 3), (110, 5), (150, 5), (160, 7)):
            result = MatchResult("A", "B", 150, 150 + margin, "B", 70,
                                 MatchStatistics(), MatchStatistics(), [], [])
            for standard, expected in ((True, 1), (False, canon_points)):
                with self.subTest(margin=margin, standard=standard):
                    table = init_results_table(["A", "B"], fifa_style=standard)
                    update_standings(table, result, fifa_style=standard)
                    self.assertEqual((table["A"]["points"], table["B"]["points"]), (0, expected))
                    self.assertEqual((table["A"]["diff"], table["B"]["diff"]), (-margin, margin))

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

    def test_canon_seeds_use_catch_time_then_group_order_for_tied_winners(self):
        winners = init_results_table(["D", "C", "B", "A"], fifa_style=False)
        for name, minutes in (("D", 120), ("C", 100), ("B", 80), ("A", 100)):
            winners[name].update({"points": 5, "snitches caught": 2,
                                  "total snitch catching time": minutes})
        self.assertEqual(build_ranked_pairs(winners), [("B", "D"), ("C", "A")])

    def test_canon_bracket_order_mirrors_seeds_and_rejects_invalid_sizes(self):
        self.assertEqual(get_bracket_order(8), [0, 7, 3, 4, 1, 6, 2, 5])
        for size in (-1, 0, 3, 6):
            with self.subTest(size=size), self.assertRaisesRegex(ValueError, "positive power of two"):
                get_bracket_order(size)

    def test_knockout_winners_advance_in_fixture_order_without_reseeding(self):
        teams = {name: create_random_team(name) for name in "ABCDEFGHIJKLMNOP"}
        cup = Tournament(teams)
        for _ in range(24):
            cup.record_result(drawn_result(cup.next_fixture))
        quarters = cup.current_round
        self.assertEqual(quarters.fixtures, [("A", "F"), ("I", "N"), ("E", "B"), ("M", "J")])
        # A catch breaks a tie, but a team that catches while behind can still lose.
        games = [
            ("A", "F", 150, 150, "F"),
            ("I", "N", 160, 150, "N"),
            ("E", "B", 150, 160, "E"),
            ("M", "J", 150, 150, "M"),
        ]
        state = random.getstate()
        for game in games:
            cup.record_result(MatchResult(*game, 60, MatchStatistics(), MatchStatistics(), [], []))
        self.assertEqual(quarters.to_dict()["winners"], ["F", "I", "B", "M"])
        self.assertEqual(cup.current_round.fixtures, [("F", "I"), ("B", "M")])
        self.assertEqual(random.getstate(), state)

    def test_house_and_world_cup_groups_keep_fixture_order_and_home_sides(self):
        names = "PONMLKJIHGFEDCBA"
        teams = {name: create_random_team(name) for name in names}
        state = random.getstate()
        single = Tournament({name: teams[name] for name in names[:4]})
        world = Tournament(teams)
        self.assertEqual(single.current_round.title, "House Cup")
        self.assertEqual(single.current_round.fixtures, world.rounds[0].fixtures)
        self.assertEqual([group.title for group in world.rounds],
                         ["Group 1", "Group 2", "Group 3", "Group 4"])
        for group, (a, b, c, d) in zip(world.rounds, ("PONM", "LKJI", "HGFE", "DCBA")):
            self.assertEqual(group.fixtures, [(a, b), (c, d), (d, b), (a, c), (c, b), (a, d)])
            self.assertEqual(list(group.standings), [a, b, c, d])
            self.assertEqual(group.results, [])
        self.assertEqual(random.getstate(), state)

    def test_watched_round_end_advances_only_when_recorded(self):
        cup = Tournament.world_cup(16, fifa_style=False)
        transitions = {6: "Group 2", 24: "Semifinals", 26: "Finals", 27: None}
        for number in range(1, 28):
            if number not in transitions:
                cup.simulate_next()
                continue
            with self.subTest(fixture=number):
                next_title = transitions[number]
                before = cup.to_dict()
                pending = cup.generate_next_result()
                state = random.getstate()
                self.assertEqual(cup.to_dict(), before)
                cup.record_result(pending)
                if next_title is None:
                    self.assertEqual(cup.stage, "complete")
                    self.assertIn(cup.champion, (pending.team1, pending.team2))
                    self.assertIsNone(cup.next_fixture)
                else:
                    self.assertEqual(cup.current_round.title, next_title)
                    self.assertEqual(cup.current_round.results, [])
                    self.assertIsNone(cup.champion)
                after = cup.to_dict()
                with self.assertRaises(ValueError):
                    cup.record_result(pending)
                self.assertEqual(cup.to_dict(), after)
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
