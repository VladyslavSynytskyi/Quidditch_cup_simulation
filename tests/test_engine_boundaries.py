"""Compatibility and dependency checks for the shared Python engine."""

import ast
import json
import random
import shutil
import subprocess
import sys
import tempfile
import unittest
from importlib import import_module
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FACTOR_FUNCTIONS = (
    "apply_weather", "apply_crowd_support", "apply_faulty_brooms",
    "apply_referee_bias", "apply_injuries", "apply_bludger_calmness",
    "apply_coach_strategy", "apply_weather_timeouts", "apply_all_factors",
)


class EngineBoundaryTests(unittest.TestCase):
    def test_engine_imports_only_itself_and_the_standard_library(self):
        # Include imports inside functions and branches that a seeded match may miss.
        allowed = sys.stdlib_module_names | {"engine"}
        for path in sorted((ROOT / "engine").rglob("*.py")):
            relative = path.relative_to(ROOT)
            for node in ast.walk(ast.parse(path.read_bytes(), filename=str(relative))):
                if isinstance(node, ast.Import):
                    modules = [alias.name for alias in node.names]
                elif isinstance(node, ast.ImportFrom):
                    if node.level:
                        self.assertLessEqual(node.level, len(relative.parent.parts),
                                             f"{relative}:{node.lineno} imports outside engine")
                        continue
                    modules = [node.module]
                else:
                    continue
                for module in modules:
                    if module.partition(".")[0] not in allowed:
                        self.fail(f"{relative}:{node.lineno} imports {module} outside the engine")

    def test_engine_finishes_cups_with_only_its_sources_and_country_data(self):
        code = """
import json, random, sys
sys.path.insert(0, ".")
from engine.tournaments import Tournament

random.seed(49)
for cup in (Tournament.house_cup(), Tournament.world_cup(16)):
    cup.simulate_remaining()
    report = cup.to_dict()
    played = sum(len(group["results"]) for group in report["rounds"])
    print(json.dumps([report["stage"], played, report["champion"] in report["teams"]]))
"""
        with tempfile.TemporaryDirectory() as folder:
            for source in (ROOT / "engine").rglob("*.py"):
                target = Path(folder) / source.relative_to(ROOT)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, target)
            shutil.copy(ROOT / "world_population.csv", folder)
            output = subprocess.check_output(
                [sys.executable, "-I", "-S", "-B", "-c", code], cwd=folder, timeout=30
            )
        self.assertEqual([json.loads(line) for line in output.splitlines()],
                         [["complete", 6, True], ["complete", 31, True]])

    def test_engine_loads_and_plays_without_interfaces_or_compatibility_modules(self):
        # Test discovery already imports both interfaces. Use a clean interpreter
        # so those cached modules cannot hide a new dependency.
        code = """
import importlib, json, pkgutil, sys
sys.path.insert(0, ".")
import engine

for module in pkgutil.walk_packages(engine.__path__, "engine."):
    importlib.import_module(module.name)

from engine.tournaments import Tournament
Tournament.house_cup().simulate_next()
forbidden = {"cli", "main", "web", "models", "random_factors", "results", "simulation", "tournaments"}
print(json.dumps(sorted(forbidden.intersection(sys.modules))))
"""
        output = subprocess.check_output(
            [sys.executable, "-I", "-S", "-B", "-c", code], cwd=ROOT, timeout=30
        )
        self.assertEqual(json.loads(output), [], "Engine loaded interface or compatibility modules")

    def test_shared_imports_remain_available(self):
        exports = {
            "models": ("Player", "Team", "create_random_player", "create_random_team"),
            "results": ("MatchEvent", "MatchResult", "MatchStatistics"),
            "random_factors": FACTOR_FUNCTIONS,
        }
        for module, names in exports.items():
            legacy = import_module(module)
            for name in names:
                with self.subTest(module=module, name=name):
                    self.assertTrue(callable(getattr(legacy, name)))
        self.assertIsInstance(import_module("models").ROLE_LIMITS, dict)
        self.assertIsInstance(import_module("random_factors").WEATHER_OPTIONS, list)

    def test_engine_returns_the_exact_types_imported_by_legacy_callers(self):
        from engine.tournaments import Tournament
        from models import Player, Team
        from results import MatchEvent, MatchResult, MatchStatistics

        self.addCleanup(random.setstate, random.getstate())
        random.seed(49)
        cup = Tournament.house_cup()
        team = next(iter(cup.teams.values()))
        self.assertIs(type(team), Team)
        self.assertIs(type(team.players[0]), Player)
        result = cup.simulate_next()
        self.assertIs(type(result), MatchResult)
        self.assertIs(type(result.team1_stats), MatchStatistics)
        self.assertIs(type(result.events[0]), MatchEvent)

    def assert_reexports(self, legacy, source, names):
        original, implementation = import_module(legacy), import_module(source)
        for name in names:
            with self.subTest(legacy=legacy, source=source, name=name):
                self.assertIs(getattr(original, name), getattr(implementation, name))

    def test_legacy_models_share_the_engine_definitions(self):
        self.assert_reexports("models", "engine.models", (
            "ROLE_LIMITS", "Player", "Team", "create_random_player", "create_random_team",
        ))

    def test_legacy_results_share_the_engine_definitions(self):
        self.assert_reexports("results", "engine.results", (
            "MatchEvent", "MatchResult", "MatchStatistics",
        ))

    def test_legacy_random_factors_share_the_engine_definitions(self):
        self.assert_reexports("random_factors", "engine.random_factors",
                              ("WEATHER_OPTIONS", *FACTOR_FUNCTIONS))

    def test_tournament_draw_imports_share_the_implementation(self):
        self.assert_reexports("engine.tournaments", "engine.draws", (
            "draw_world_cup", "draw_replacements", "get_team_allocation",
            "load_countries_by_continent", "pick_random_teams_by_continent",
        ))

    def test_tournament_standings_imports_share_the_implementation(self):
        self.assert_reexports("engine.tournaments", "engine.standings", (
            "init_results_table", "ranked_names", "update_standings",
        ))
        from tournaments import TEAM_NAMES, init_results_table

        self.assertEqual(list(init_results_table()), TEAM_NAMES)

    def test_tournament_bracket_imports_share_the_implementation(self):
        self.assert_reexports("engine.tournaments", "engine.brackets", (
            "ROUND_TITLES", "build_ranked_pairs", "build_split_bracket_pairs",
            "get_bracket_order", "knockout_winner",
        ))

    def test_tournament_schedule_imports_share_the_implementation(self):
        self.assert_reexports("engine.tournaments", "engine.schedule", ("Round", "SCHEDULE_INDICES"))

    def test_legacy_match_and_cup_imports_share_the_implementations(self):
        self.assert_reexports("simulation", "engine.simulation", (
            "get_attack_value", "get_defense_value", "get_seeker_skill", "simulate_match_detailed",
        ))
        self.assert_reexports("tournaments", "engine.tournaments", (
            "SCHEDULE_INDICES", "TEAM_NAMES", "Tournament", "build_ranked_pairs",
            "build_split_bracket_pairs", "create_default_teams", "get_bracket_order",
            "get_team_allocation", "init_results_table", "load_countries_by_continent",
            "pick_random_teams_by_continent",
        ))
        for module in ("simulation", "tournaments"):
            self.assert_reexports(module, "cli.matches", ("simulate_match",))
        self.assert_reexports("tournaments", "cli.tournaments", (
            "canon_group", "display_bracket", "display_groups", "display_teams",
            "print_results_table", "print_schedule", "round_robin_group",
            "run_tournament", "tournament_4_teams",
        ))
