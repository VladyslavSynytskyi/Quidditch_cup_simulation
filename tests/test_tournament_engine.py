import io
import json
import random
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from engine.tournaments import Tournament, ranked_names
from models import create_random_team
from results import MatchResult, MatchStatistics


class TournamentEngineTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(123)

    def test_house_cup_plays_silently_and_retains_each_result(self):
        with patch("builtins.input", side_effect=AssertionError("Unexpected prompt")), \
                redirect_stdout(io.StringIO()) as output:
            cup = Tournament.house_cup()
            self.assertEqual(cup.total_fixtures, 6)
            group = cup.current_round
            first = cup.simulate_next()
            self.assertEqual((first.team1, first.team2), group.fixtures[0])
            self.assertEqual(cup.next_fixture, group.fixtures[1])
            self.assertEqual(len(group.results), 1)
            champion = cup.simulate_remaining()
        self.assertEqual(output.getvalue(), "")
        self.assertEqual(len(group.results), 6)
        self.assertIs(group.results[0], first)
        self.assertEqual(champion, ranked_names(group.standings)[0])
        self.assertEqual(cup.stage, "complete")
        self.assertIsNone(cup.next_fixture)
        self.assertIsNone(cup.current_round)

    def test_stepping_and_bulk_play_produce_identical_tournaments(self):
        teams = {str(i): create_random_team(str(i)) for i in range(16)}
        for fifa in (True, False):
            with self.subTest(fifa=fifa):
                initial = random.getstate()
                bulk = Tournament(teams, fifa)
                bulk.simulate_remaining()
                final = random.getstate()

                random.setstate(initial)
                cup = Tournament(teams, fifa)
                cup.simulate_next()
                cup.simulate_round()
                self.assertEqual([len(r.results) for r in cup.rounds], [6, 0, 0, 0])
                self.assertIs(cup.current_round, cup.rounds[1])
                cup.simulate_group_stage()
                self.assertEqual(cup.stage, "knockout")
                self.assertEqual(len(cup.current_round.fixtures), 4 if fifa else 2)
                self.assertEqual(cup.current_round.results, [])
                cup.simulate_next()
                cup.simulate_round()
                self.assertEqual(cup.current_round.results, [])
                cup.simulate_remaining()
                self.assertEqual(cup.rounds, bulk.rounds)
                self.assertEqual(cup.champion, bulk.champion)
                self.assertEqual(random.getstate(), final)

    def test_every_world_cup_size_and_format_reaches_one_final(self):
        with patch("builtins.input", side_effect=AssertionError("Unexpected prompt")), \
                redirect_stdout(io.StringIO()) as output:
            for size in (16, 32, 64):
                for fifa in (True, False):
                    with self.subTest(size=size, fifa=fifa):
                        cup = Tournament.world_cup(size, fifa)
                        total = cup.total_fixtures
                        champion = cup.simulate_remaining()
                        groups = size // 4
                        qualifiers = groups * (2 if fifa else 1)
                        self.assertEqual(total, groups * 6 + qualifiers - 1)
                        self.assertEqual(cup.total_fixtures, total)
                        self.assertEqual(sum(len(r.results) for r in cup.rounds), total)
                        self.assertEqual(cup.rounds[-1].title, "Finals")
                        self.assertEqual(len(cup.rounds[-1].results), 1)
                        self.assertIn(champion, cup.rounds[-1].fixtures[0])
                        self.assertEqual(cup.stage, "complete")
        self.assertEqual(output.getvalue(), "")

    def test_next_fixture_time_limit_follows_the_stage(self):
        for standard in (True, False):
            with self.subTest(standard=standard):
                cup = Tournament.world_cup(16, fifa_style=standard)
                self.assertEqual(cup.next_fixture_time_limit, None if standard else 240)
                cup.simulate_group_stage()
                self.assertEqual(cup.stage, "knockout")
                self.assertIsNone(cup.next_fixture_time_limit)
                cup.simulate_remaining()
                self.assertIsNone(cup.next_fixture_time_limit)

    def test_tied_knockout_advances_snitch_catcher_without_group_time_limit(self):
        cup = Tournament.world_cup(16, fifa_style=False)
        cup.simulate_group_stage()
        cup.simulate_round()
        home, away = cup.next_fixture
        tied = MatchResult(home, away, 150, 150, away, 300, MatchStatistics(), MatchStatistics(), [], [])
        with patch("engine.tournaments.simulate_match_detailed", return_value=tied) as play:
            cup.simulate_next()
        play.assert_called_once_with(cup.teams[home], cup.teams[away], None)
        self.assertEqual(cup.champion, away)
        self.assertEqual(cup.to_dict()["rounds"][-1]["winners"], [away])

    def test_export_is_independent_and_does_not_consume_randomness(self):
        cup = Tournament.world_cup(16)
        result = cup.simulate_next()
        state = random.getstate()
        snapshot = cup.to_dict()
        data = json.loads(json.dumps(snapshot))
        self.assertEqual(data["stage"], "groups")
        self.assertEqual(data["next_fixture"], list(cup.next_fixture))
        self.assertEqual(data["rounds"][0]["ranking"], ranked_names(cup.current_round.standings))
        self.assertEqual(data["rounds"][0]["results"][0]["events"][-1]["minute"], result.duration)
        snapshot["rounds"][0]["results"][0]["events"].clear()
        self.assertTrue(result.events)
        self.assertEqual(random.getstate(), state)

    def test_completed_tournament_cannot_play_an_extra_match(self):
        cup = Tournament.house_cup()
        champion = cup.simulate_remaining()
        state = random.getstate()
        with self.assertRaises(RuntimeError):
            cup.simulate_next()
        cup.simulate_round()
        cup.simulate_group_stage()
        self.assertEqual(cup.simulate_remaining(), champion)
        self.assertEqual(random.getstate(), state)

    def test_deferred_results_match_immediate_play_without_double_counting(self):
        cup = Tournament.house_cup()
        reference = Tournament(cup.teams)
        initial = random.getstate()
        reference.simulate_remaining()
        final = random.getstate()
        random.setstate(initial)
        for expected in reference.rounds[0].results:
            snapshot = cup.to_dict()
            result = cup.generate_next_result()
            self.assertEqual(result, expected)
            self.assertEqual(cup.to_dict(), snapshot)
            cup.record_result(result)
            with self.assertRaises(ValueError):
                cup.record_result(result)
        self.assertEqual(random.getstate(), final)
        self.assertEqual(cup.to_dict(), reference.to_dict())

    def test_invalid_world_cup_size_is_rejected_before_the_draw(self):
        state = random.getstate()
        with self.assertRaises(ValueError):
            Tournament.world_cup(8)
        self.assertEqual(random.getstate(), state)
