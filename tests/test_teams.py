import io
import json
import random
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from main import load_teams, save_teams
from models import Player, Team, create_random_team


class TeamTests(unittest.TestCase):
    def test_role_limits_apply_before_team_is_full(self):
        for role, limit in {"Chaser": 3, "Beater": 2, "Keeper": 1, "Seeker": 1}.items():
            with self.subTest(role=role):
                team = Team("A")
                for i in range(limit):
                    self.assertEqual(team.missing_roles()[role], limit - i)
                    self.assertTrue(team.add_player(Player(str(i), role, 5)))
                self.assertNotIn(role, team.missing_roles())
                with redirect_stdout(io.StringIO()):
                    self.assertFalse(team.add_player(Player("Extra", role, 5)))
                self.assertEqual(len(team.players), limit)

    def test_unknown_role_is_rejected(self):
        team = Team("A")
        with redirect_stdout(io.StringIO()):
            self.assertFalse(team.add_player(Player("Extra", "Coach", 5)))
        self.assertEqual(team.players, [])

    def test_random_team_has_a_complete_legal_roster(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(42)
        team = create_random_team("A")
        self.assertCountEqual(
            [p.role for p in team.players],
            ["Chaser"] * 3 + ["Beater"] * 2 + ["Keeper", "Seeker"],
        )
        self.assertTrue(all(1 <= p.skill <= 10 for p in team.players))
        self.assertEqual(team.missing_roles(), {})
        with redirect_stdout(io.StringIO()):
            self.assertFalse(team.add_player(Player("Extra", "Chaser", 5)))
        self.assertEqual(len(team.players), 7)

    def test_cli_round_trip_preserves_existing_team_file_format(self):
        sample = Path(__file__).resolve().parents[1] / "DenSKo.json"
        original = json.loads(sample.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "saved.json"
            filenames = [str(sample), str(target), str(target)]
            with patch("builtins.input", side_effect=filenames), redirect_stdout(io.StringIO()):
                teams = load_teams()
                save_teams(teams)
                restored = load_teams()
            self.assertEqual(json.loads(target.read_text(encoding="utf-8")), original)
        self.assertEqual(set(restored), {"Denmark", "South Korea"})
        for entry in original:
            self.assertEqual(restored[entry["name"]].to_dict(), entry)

    def test_blank_load_preserves_the_active_collection_and_standalone_default(self):
        current = {"Owls": Team("Owls")}
        with patch("builtins.input", return_value=" "), redirect_stdout(io.StringIO()):
            self.assertIs(load_teams(current=current), current)
            self.assertEqual(load_teams(), {})

    def test_loading_missing_file_returns_empty_collection(self):
        with tempfile.TemporaryDirectory() as directory:
            missing = str(Path(directory) / "missing.json")
            with patch("builtins.input", return_value=missing), redirect_stdout(io.StringIO()):
                self.assertEqual(load_teams(), {})
