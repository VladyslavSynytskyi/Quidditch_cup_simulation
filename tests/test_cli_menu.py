"""Exercise complete terminal sessions through the public menu entry point."""

import io
import json
import random
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import call, patch

import main


class MenuTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(42)

    def run_menu(self, *answers):
        # Keep input() real so the transcript includes its prompts.
        commands = io.StringIO("\n".join((*answers, "0")) + "\n")
        with patch("sys.stdin", commands), redirect_stdout(io.StringIO()) as output:
            main.main()
        self.assertEqual(commands.read(), "", "The menu exited early")
        self.assertTrue(output.getvalue().endswith("Choose an option: Goodbye!\n"))
        return output.getvalue()

    def test_menu_order_and_retry_after_invalid_choice(self):
        text = self.run_menu("unknown")
        menu = (
            "=== Quidditch Simulation CLI ===\n"
            "1. Create a new team\n2. Add player to a team\n3. View team info\n"
            "4. List all teams\n5. Create a random team\n6. Save teams to file\n"
            "7. Load teams from file\n8. Simulate a match\n9. Play a tournament\n"
            "0. Exit\nChoose an option: "
        )
        self.assertEqual(text.count("Unofficial, non-commercial fan project."), 1)
        self.assertIn(menu + "Invalid option.\n\n" + menu, text)

    def test_retries_preserve_teams_but_a_new_session_starts_empty(self):
        state = random.getstate()
        text = self.run_menu("1", "Owls", "n", "", "01", "10", " 4 ")
        self.assertEqual(text.count("Invalid option."), 3)
        self.assertIn("Choose an option: - Owls\n", text)
        self.assertIn("No teams created yet.", self.run_menu("4"))
        self.assertEqual(random.getstate(), state)

    def test_empty_team_survives_duplicate_creation_from_either_option(self):
        state = random.getstate()
        text = self.run_menu(
            "4", "3", "Owls", "1", "Owls", "n",
            "1", "Owls", "5", " Owls ", "4", "3", "Owls",
        )
        self.assertIn("No teams created yet.", text)
        self.assertIn("Team not found.", text)
        self.assertEqual(text.count("Team already exists!"), 2)
        self.assertEqual(text.count("Do you want to auto-create random players"), 1)
        self.assertIn("Choose an option: - Owls\n", text)
        self.assertIn("Team: Owls\n  \n", text)
        self.assertEqual(random.getstate(), state)

    def test_last_open_role_remains_available_after_an_unknown_role(self):
        text = self.run_menu(
            "1", "Owls", "n",
            "2", "Owls", "Chaser", "", "n", "5",
            "2", "Owls", "Beater", "", "n", "6",
            "2", "Owls", "Chaser", "", "n", "7",
            "2", "Owls", "Keeper", "", "n", "8",
            "2", "Owls", "Beater", "", "n", "9",
            "2", "Owls", "Seeker", "", "n", "10",
            "2", "Owls", "Wizard",
            "2", "Owls", "Chaser", "", "n", "1",
            "2", "Owls",
        )
        last_slot = "Roles you can add (remaining slots):\n- Chaser: 1 left\nEnter player role: "
        self.assertEqual(text.count(last_slot), 2)
        self.assertIn("Cannot add more Wizards.", text)
        self.assertIn("Added Chaser 3 (Chaser, Skill: 1) to team 'Owls'.", text)
        self.assertIn("Team already has all roles filled.", text)

    def test_manual_players_keep_role_numbering_and_skill_limits(self):
        state = random.getstate()
        text = self.run_menu(
            " 1 ", " Owls ", "n",
            "2", "Owls", " chASer ", " Sky ", "n", "1",
            "2", "Owls", "Chaser", "", "n", "10",
            "3", "Owls",
        )
        self.assertIn("- Chaser: 2 left", text)
        self.assertIn("Team: Owls\n  Sky (Chaser, Skill: 1)\n  Chaser 2 (Chaser, Skill: 10)", text)
        self.assertEqual(random.getstate(), state)

    def test_rejected_players_leave_the_slot_open_and_consume_no_draws(self):
        rng = random.Random(42)
        skill = rng.randint(1, 10)
        text = self.run_menu(
            "2", "1", "Owls", "n", "2", "Missing",
            "2", "Owls", "Keeper", "", "n", "ten",
            "2", "Owls", "Keeper", "", "n", "0",
            "2", "Owls", "Keeper", "", "n", "11",
            "2", "Owls", "Keeper", "", " Y ",
            "2", "Owls", "Keeper",
        )
        self.assertIn("No teams created yet.", text)
        self.assertIn("Team does not exist!", text)
        self.assertIn("Please enter a number.", text)
        self.assertEqual(text.count("Skill should be between 1 and 10."), 2)
        self.assertIn(f"Added Keeper 1 (Keeper, Skill: {skill}) to team 'Owls'.", text)
        self.assertIn("Cannot add more Keepers.", text)
        self.assertEqual(random.getstate(), rng.getstate())

    def test_both_random_creation_paths_and_duplicates_preserve_rosters(self):
        rng = random.Random(42)
        skills = [rng.randint(1, 10) for _ in range(14)]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "teams.json"
            text = self.run_menu(
                "1", "Z", "Y", "5", "A", "1", "A", "5", "Z",
                "2", "Z", "4", "6", str(path),
            )
            teams = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(text.count("Team already exists!"), 2)
        self.assertIn("Team already has all roles filled.", text)
        self.assertIn("- Z\n- A\n", text)
        self.assertEqual([team["name"] for team in teams], ["Z", "A"])
        self.assertEqual([p["skill"] for team in teams for p in team["players"]], skills)
        self.assertEqual(random.getstate(), rng.getstate())

    def test_successful_load_replaces_the_collection_and_preserves_saved_players(self):
        with tempfile.TemporaryDirectory() as folder:
            path = str(Path(folder) / "my teams.json")
            text = self.run_menu(
                "1", "A", "n", "2", "A", "Seeker", "Alex", "n", "8",
                "6", path, "1", "B", "n", "7", path, "3", "B", "3", "A",
            )
        self.assertIn(f"Teams saved to {path}", text)
        self.assertIn(f"Loaded 1 teams from {path}", text)
        self.assertIn("Team not found.", text)
        self.assertIn("Team: A\n  Alex (Seeker, Skill: 8)", text)

    def test_edits_and_saves_use_the_most_recently_loaded_collection(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "teams.json"
            self.run_menu(
                "1", "Owls", "n", "6", str(path), "1", "Extra", "n",
                "7", str(path), "2", "Owls", "Keeper", "Sky", "n", "9",
                "5", "Bats", "6", str(path),
            )
            teams = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual([team["name"] for team in teams], ["Owls", "Bats"])
        self.assertEqual(teams[0]["players"], [{"name": "Sky", "role": "Keeper", "skill": 9}])
        self.assertEqual(len(teams[1]["players"]), 7)

    def test_failed_loads_keep_unsaved_players_and_allow_a_retry(self):
        with tempfile.TemporaryDirectory() as folder:
            missing = Path(folder) / "missing.json"
            saved = Path(folder) / "saved.json"
            text = self.run_menu(
                "1", "Owls", "n", "2", "Owls", "Keeper", "Sky", "n", "9",
                "7", "  ", "3", "Owls", "7", str(missing), "3", "Owls",
                "7", folder, "6", str(saved), "7", str(saved), "3", "Owls",
            )
        self.assertIn("Invalid filename.", text)
        self.assertIn(f"No file named {missing} found.", text)
        self.assertIn(f"Could not read {folder}.", text)
        self.assertEqual(text.count("Team: Owls\n  Sky (Keeper, Skill: 9)"), 3)
        self.assertEqual(text.count("Loaded "), 1)

    def test_invalid_file_leaves_the_entire_collection_intact(self):
        keeper = {"name": "Sam", "role": "Keeper", "skill": 5}
        entries = [
            "not JSON", "{}", "[null]", '[{"name": "A", "players": []}, {}]',
            '[{"name": "A", "players": {}}]',
        ]
        for players in (
            [keeper, keeper], [dict(keeper, role="Coach")], [dict(keeper, name=None)],
            [dict(keeper, skill=11)], [dict(keeper, skill=True)],
        ):
            entries.append(json.dumps([{"name": "A", "players": players}]))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "invalid.json"
            for entry in entries:
                with self.subTest(entry=entry):
                    path.write_text(entry, encoding="utf-8")
                    text = self.run_menu("1", "Owls", "n", "7", str(path), "4")
                    self.assertIn("Invalid team file.", text)
                    self.assertNotIn("Loaded ", text)
                    self.assertIn("Choose an option: - Owls\n\n", text)

    def test_loading_a_saved_empty_list_replaces_unsaved_teams(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "empty teams.json"
            text = self.run_menu("6", f" {path} ", "1", "Owls", "n", "7", f" {path} ", "4")
            self.assertEqual(path.read_bytes(), b"[]")
        self.assertIn(f"Teams saved to {path}", text)
        self.assertIn(f"Loaded 0 teams from {path}", text)
        self.assertIn("No teams created yet.", text)

    def test_blank_save_filename_returns_to_the_menu_without_losing_teams(self):
        text = self.run_menu("1", "Owls", "n", "6", "   ", "4")
        self.assertIn("Enter filename to save teams (e.g., teams.json): Invalid filename.", text)
        self.assertNotIn("Teams saved to", text)
        self.assertIn("Choose an option: - Owls\n", text)

    def test_match_requires_two_distinct_complete_teams_and_keeps_selection_order(self):
        with patch("main.simulate_match") as play:
            text = self.run_menu(
                "8", "1", "Empty", "n", "5", "A",
                "8", "Missing", "A", "8", "A", "A", "8", "A", "Empty",
                "5", "B", "8", " B ", "A",
            )
        self.assertIn("You need at least two teams", text)
        self.assertIn("One or both teams not found.", text)
        self.assertIn("Choose two different teams.", text)
        self.assertIn("Both teams must have 7 players.", text)
        play.assert_called_once()
        self.assertEqual([team.name for team in play.call_args.args], ["B", "A"])

    def test_invalid_match_choices_return_to_the_menu_without_random_draws(self):
        state = random.getstate()
        text = self.run_menu(
            "1", "Z", "n", "8", "1", "A", "n",
            "8", "Missing", "Missing", "8", "A", "A", "8", "Z", "A", "4",
        )
        selection = "Available teams:\n- Z\n- A\nEnter name of Team 1: Enter name of Team 2: "
        self.assertEqual(text.count(selection), 3)
        self.assertIn(selection + "One or both teams not found.", text)
        self.assertIn(selection + "Choose two different teams.", text)
        self.assertIn(selection + "Both teams must have 7 players.", text)
        self.assertIn("Choose an option: - Z\n- A\n", text)
        self.assertEqual(random.getstate(), state)

    def test_all_world_cup_sizes_accept_both_rules_and_the_legacy_alias(self):
        state = random.getstate()
        for size in (16, 32, 64):
            for rules, standard in ((" Standard ", True), (" caNON ", False), (" FiFa ", True)):
                with self.subTest(size=size, rules=rules), patch("main.run_tournament") as play:
                    text = self.run_menu("9", f" {size} ", rules)
                    self.assertIn("How many teams do you want to simulate? (4/16/32/64): "
                                  "Group rules (standard/canon): ", text)
                    play.assert_called_once_with(size, standard)
        self.assertEqual(random.getstate(), state)

    def test_tournament_validation_and_dispatch(self):
        state = random.getstate()
        with patch("main.tournament_4_teams") as house, patch("main.run_tournament") as world:
            text = self.run_menu(
                "9", "many", "9", "8", "9", "16", "unknown", "9", "4",
                "9", "16", " Standard ", "9", "32", "CANON", "9", "64", "fifa",
            )
        self.assertIn("Please enter a valid number", text)
        self.assertIn("Invalid number of teams.", text)
        self.assertIn("Invalid input. Please enter 'standard' or 'canon'.", text)
        self.assertEqual(text.count("Group rules (standard/canon): "), 4)
        house.assert_called_once_with()
        self.assertEqual(world.call_args_list, [call(16, True), call(32, False), call(64, True)])
        self.assertEqual(random.getstate(), state)
