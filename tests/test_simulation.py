import io
import json
import random
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from models import Team
from random_factors import apply_crowd_support, apply_weather, apply_weather_timeouts
from simulation import get_attack_value, get_defense_value, get_seeker_skill, simulate_match


class MatchTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        sample = Path(__file__).resolve().parents[1] / "DenSKo.json"
        self.rosters = json.loads(sample.read_text(encoding="utf-8"))
        self.home, self.away = map(Team.from_dict, self.rosters)

    def play(self, seed, time_limit=None):
        # Baselines recorded with the original 1.1.6 engine and bundled rosters.
        random.seed(seed)
        with redirect_stdout(io.StringIO()) as output:
            result = simulate_match(self.home, self.away, time_limit)
        return result, output.getvalue()

    def test_role_weighting_and_boost_cap(self):
        self.assertEqual(get_attack_value(self.home), 19.5)
        self.assertEqual(get_defense_value(self.home), 16.5)
        self.assertEqual(get_seeker_skill(self.home), 8)
        self.assertEqual(get_attack_value(self.home, boost=2), 24.5)
        self.assertEqual(get_defense_value(self.home, boost=2), 19.5)

    def test_snitch_ends_match_and_adds_150_points(self):
        result, output = self.play(seed=42)
        self.assertEqual(result, (30, 210, "South Korea", 46))
        self.assertIn("Denmark: 5 attacks, 3 goals, 2 misses", output)
        self.assertIn("South Korea: 11 attacks, 6 goals, 5 misses", output)
        self.assertTrue(output.rstrip().endswith("46': South Korea's Seeker catches the Snitch! (+150 points)"))

    def test_time_limit_ends_match_without_snitch_bonus(self):
        result, output = self.play(seed=42, time_limit=30)
        self.assertEqual(result, (30, 50, None, 30))
        self.assertIn("Snitch was not caught", output)
        self.assertNotIn("catches the Snitch", output)

    def test_scored_penalty_counts_separately_from_regular_goals(self):
        result, output = self.play(seed=1)
        self.assertEqual(result, (80, 190, "South Korea", 54))
        self.assertIn("South Korea: 12 attacks, 3 goals, 9 misses", output)
        self.assertIn("South Korea: 1 awarded, 1 scored", output)
        self.assertIn("33': Penalty for South Korea! chaser 2 vs keeper: GOAL! (50-40)", output)

    def test_saved_penalties_and_strategic_timeout(self):
        result, output = self.play(seed=7)
        self.assertEqual(result, (190, 80, "Denmark", 53))
        self.assertIn("Denmark: 2 awarded, 0 scored", output)
        self.assertIn("44': Strategic timeout! South Korea calls it.", output)

    def test_match_effects_do_not_change_saved_rosters(self):
        self.play(seed=7)
        self.assertEqual([self.home.to_dict(), self.away.to_dict()], self.rosters)

    def test_weather_changes_every_players_skill(self):
        for roll, expected, delta in [
            (0.2, "Cloudy", 1), (0.55, "Sunny", 0), (0.75, "Windy", -1),
            (0.85, "Rainy", -2), (0.95, "Foggy", -1),
        ]:
            with self.subTest(weather=expected), patch("random.random", return_value=roll):
                changes, _, weather = apply_weather(self.home, self.away)
                self.assertEqual(weather, expected)
                self.assertEqual(changes, {id(p): delta for p in self.home.players + self.away.players})

    def test_extra_weather_penalties_are_role_specific(self):
        for weather, role, penalty in [("Windy", "Beater", -1), ("Foggy", "Seeker", -2)]:
            with self.subTest(weather=weather):
                effects = apply_weather_timeouts(weather, self.home, self.away)
                players = self.home.players + self.away.players
                self.assertEqual(effects["skill_debuffs"], {id(p): penalty for p in players if p.role == role})
                self.assertEqual(effects["timeouts"], [])

    def test_crowd_support_only_boosts_the_supported_team(self):
        with patch("random.random", side_effect=[0.24, 0.25]):
            home, _ = apply_crowd_support(self.home, self.home.name)
            away, _ = apply_crowd_support(self.away, self.away.name)
        self.assertEqual(home, {id(p): 1 for p in self.home.players})
        self.assertEqual(away, {})
