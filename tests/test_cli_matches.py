import io
import random
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from cli.matches import print_match_result, simulate_match
from engine.simulation import simulate_match_detailed
from main import main
from models import create_random_team


class MatchPresentationTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(42)
        self.home = create_random_team("Home")
        self.away = create_random_team("Away")

    def test_display_reuses_result_without_changing_random_state(self):
        result = simulate_match_detailed(self.home, self.away)
        snapshot = result.to_dict()
        state = random.getstate()
        with redirect_stdout(io.StringIO()) as first:
            print_match_result(result)
        with redirect_stdout(io.StringIO()) as second:
            print_match_result(result)
        self.assertIn("--- Match Highlights ---", first.getvalue())
        self.assertEqual(first.getvalue(), second.getvalue())
        self.assertEqual(random.getstate(), state)
        self.assertEqual(result.to_dict(), snapshot)

    def test_rematch_uses_next_random_draws(self):
        state = random.getstate()
        expected = []
        for _ in range(2):
            result = simulate_match_detailed(self.home, self.away, time_limit=30)
            expected.append((result.team1_score, result.team2_score, result.snitch_catcher, result.duration))
        after_two_matches = random.getstate()

        random.setstate(state)
        with redirect_stdout(io.StringIO()) as output:
            actual = [simulate_match(self.home, self.away, time_limit=30) for _ in range(2)]
        self.assertEqual(actual, expected)
        self.assertEqual(random.getstate(), after_two_matches)
        self.assertEqual(output.getvalue().count("--- Match Result ---"), 2)

    def test_menu_prints_one_report_for_loaded_teams(self):
        sample = Path(__file__).resolve().parents[1] / "DenSKo.json"
        answers = ["7", str(sample), "8", "Denmark", "South Korea", "0"]
        random.seed(42)
        with patch("builtins.input", side_effect=answers), redirect_stdout(io.StringIO()) as output:
            main()
        report = output.getvalue()
        self.assertEqual(report.count("--- Match Result ---"), 1)
        self.assertIn("Denmark: 30 - South Korea: 210", report)
        self.assertIn("46': South Korea's Seeker catches the Snitch!", report)
        self.assertTrue(report.rstrip().endswith("Goodbye!"))
