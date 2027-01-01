import io
import random
import unittest
from itertools import combinations
from pathlib import Path
from unittest.mock import patch

import main
import tournaments
from engine.simulation import simulate_match_detailed
from models import create_random_team
from results import MatchEvent, MatchResult, MatchStatistics


def scripted_match(play):
    """Supply the original score fixtures at the engine's structured match boundary."""
    def simulate(a, b, limit):
        args = (a, b) if limit is None else (a, b, limit)
        left, right, catcher, duration = play(*args)
        events = []
        if catcher is None:
            events.append(MatchEvent(duration, "time_limit", None, 0, (left, right), "Time expired"))
        return MatchResult(a.name, b.name, left, right, catcher, duration,
                           MatchStatistics(), MatchStatistics(), [], events)

    return patch("engine.tournaments.simulate_match_detailed", side_effect=simulate)


class TournamentTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(42)
        self.names = ["A", "B", "C", "D"]
        self.teams = {name: create_random_team(name) for name in self.names}
        capture = patch("sys.stdout", new_callable=io.StringIO)
        self.output = capture.start()
        self.addCleanup(capture.stop)
        prompts = patch("builtins.input", return_value="")
        prompts.start()
        self.addCleanup(prompts.stop)

    def test_house_cup_plays_each_pair_once_and_splits_draw_points(self):
        def draw(a, b):
            return 150, 150, a.name, 60

        with scripted_match(draw) as play:
            with patch("cli.tournaments.print_results_table") as display:
                tournaments.tournament_4_teams()
        fixtures = [frozenset((a.name, b.name)) for (a, b, limit), _ in play.call_args_list]
        self.assertCountEqual(fixtures, map(frozenset, combinations(tournaments.TEAM_NAMES, 2)))
        standings = display.call_args[0][0]
        for name in tournaments.TEAM_NAMES:
            self.assertEqual(standings[name], {"points": 1.5, "scored": 450, "conceded": 450, "diff": 0})

    def test_fifa_top_two_qualify_in_score_difference_order(self):
        # A and B both win once and draw twice. B has the larger winning margin.
        scores = {
            ("A", "B"): (150, 150), ("C", "D"): (150, 150),
            ("D", "B"): (130, 150), ("A", "C"): (150, 140),
            ("C", "B"): (150, 150), ("A", "D"): (150, 150),
        }

        def play(a, b):
            left, right = scores[a.name, b.name]
            return left, right, a.name if left >= right else b.name, 60

        with scripted_match(play):
            qualifiers = tournaments.round_robin_group(self.names, self.teams)
        self.assertEqual(qualifiers, ["B", "A"])
        self.assertIn("B (2.0 pts, 20 diff, 450 for, 430 conceded)", self.output.getvalue())

    def test_cli_offers_both_rules_and_accepts_the_legacy_name(self):
        for choice, standard in [("Standard", True), ("Canon", False), ("fifa", True)]:
            with self.subTest(choice=choice), \
                    patch("builtins.input", side_effect=["9", "16", choice, "0"]) as prompts, \
                    patch("main.run_tournament") as play:
                main.main()
                self.assertIn("standard/canon", prompts.call_args_list[2].args[0])
                play.assert_called_once_with(16, standard)

    def test_canon_margin_bonuses_and_four_hour_limit(self):
        for margin, bonus in [(50, 0), (60, 1), (100, 1), (110, 3), (150, 3), (160, 5)]:
            with self.subTest(margin=margin):
                def play(a, b, limit):
                    self.assertEqual(limit, 240)
                    if (a.name, b.name) == ("A", "B"):
                        return margin, 0, None, limit
                    return 0, 0, None, limit

                with scripted_match(play):
                    winner, stats = tournaments.canon_group(self.names, self.teams)
                self.assertEqual(winner, "A")
                self.assertEqual(stats["points"], 2 + bonus + 2)  # One win and two draws
                self.assertEqual(stats["diff"], margin)

    def test_canon_ties_favor_more_catches_then_shorter_catching_time(self):
        def play(a, b, limit):
            if (a.name, b.name) == ("A", "B"):
                return 150, 150, "A", 90
            if (a.name, b.name) == ("C", "D"):
                return 150, 150, "C", 60
            return 0, 0, None, limit

        with scripted_match(play):
            winner, stats = tournaments.canon_group(self.names, self.teams)
        self.assertEqual(winner, "C")
        self.assertEqual(stats["snitches caught"], 1)
        self.assertEqual(stats["total snitch catching time"], 60)

    def test_fifa_bracket_crosses_adjacent_groups(self):
        pairs = tournaments.build_split_bracket_pairs(["A", "B", "C", "D"], ["a", "b", "c", "d"])
        self.assertEqual(pairs, [("A", "b"), ("C", "d"), ("B", "a"), ("D", "c")])

    def test_canon_bracket_matches_highest_seeds_with_lowest(self):
        standings = {
            rank: {"points": 9 - rank, "snitches caught": 1, "total snitch catching time": 50,
                   "diff": 0, "scored": 150}
            for rank in range(8, 0, -1)
        }
        self.assertEqual(tournaments.build_ranked_pairs(standings), [(1, 8), (4, 5), (2, 7), (3, 6)])

    def test_world_cup_draws_distinct_countries_for_every_size(self):
        data = Path(__file__).resolve().parents[1] / "world_population.csv"
        for size in (16, 32, 64):
            with self.subTest(size=size):
                countries = tournaments.pick_random_teams_by_continent(size, data)
                self.assertEqual(len(countries), size)
                self.assertEqual(len(set(countries)), size)

    def test_world_cup_crowns_the_final_winner_in_both_formats(self):
        def record_match(a, b, *args):
            result = simulate_match_detailed(a, b, *args)
            matches.append(result)
            return result

        for fifa_style in (True, False):
            with self.subTest(fifa_style=fifa_style):
                matches = []
                countries = [f"Team {i}" for i in range(16)]
                with patch("engine.draws.pick_random_teams_by_continent", return_value=countries), \
                        patch("engine.tournaments.simulate_match_detailed", side_effect=record_match):
                    tournaments.run_tournament(16, fifa_style)
                self.assertEqual({name for game in matches for name in (game.team1, game.team2)},
                                 set(countries))
                qualifiers = 8 if fifa_style else 4
                self.assertEqual(len(matches), 4 * 6 + qualifiers - 1)
                final = matches[-1]
                winner = final.team1 if final.team1_score > final.team2_score else final.team2
                if final.team1_score == final.team2_score:
                    winner = final.snitch_catcher
                last_line = self.output.getvalue().strip().splitlines()[-1]
                self.assertIn(f"{winner} WINS THE QUIDDITCH WORLD CUP!", last_line)
