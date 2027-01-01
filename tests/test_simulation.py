import io
import json
import random
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from engine.attacks import boosts_for_attack, play_attack
from engine.match_clock import maybe_take_weather_break, try_snitch_catch
from engine.match_state import MatchState
from engine.penalties import PenaltySchedule
from engine.strategic_timeouts import StrategicTimeouts
from models import Team, create_random_team
from random_factors import apply_crowd_support, apply_weather, apply_weather_timeouts
from results import MatchEvent, MatchResult, MatchStatistics
from simulation import (
    get_attack_value, get_defense_value, get_seeker_skill,
    simulate_match, simulate_match_detailed,
)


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

    def play_detailed(self, seed, time_limit=None):
        random.seed(seed)
        with redirect_stdout(io.StringIO()) as output:
            result = simulate_match_detailed(self.home, self.away, time_limit)
        self.assertEqual(output.getvalue(), "")
        return result

    def test_detailed_result_contains_regular_and_penalty_statistics(self):
        result = self.play_detailed(seed=1)
        self.assertIsInstance(result, MatchResult)
        self.assertEqual((result.team1, result.team2), ("Denmark", "South Korea"))
        self.assertEqual(result.team1_stats, MatchStatistics(attacks=12, goals=8, saves=9))
        self.assertEqual(result.team2_stats, MatchStatistics(
            attacks=12, goals=3, saves=4, penalties_awarded=1, penalties_scored=1,
        ))
        penalty = next(e for e in result.events if e.type == "penalty_scored")
        self.assertEqual((penalty.minute, penalty.team, penalty.score), (33, "South Korea", (50, 40)))
        self.assertEqual(penalty.details, {"chaser": "chaser 2", "keeper": "keeper"})

    def test_event_playback_reproduces_every_score_in_order(self):
        points = {"goal": 10, "penalty_scored": 10, "snitch_caught": 150}
        for seed in (0, 1, 4, 7, 42):
            with self.subTest(seed=seed):
                result = self.play_detailed(seed)
                score = {result.team1: 0, result.team2: 0}
                minute = 0
                for event in result.events:
                    self.assertIsInstance(event, MatchEvent)
                    self.assertGreaterEqual(event.minute, minute)
                    minute = event.minute
                    self.assertEqual(event.points, points.get(event.type, 0))
                    if event.points:
                        score[event.team] += event.points
                    self.assertEqual(event.score, (score[result.team1], score[result.team2]))
                self.assertEqual(minute, result.duration)
                self.assertEqual(event.type, "snitch_caught")
                self.assertEqual(event.team, result.snitch_catcher)
                self.assertEqual(event.score, (result.team1_score, result.team2_score))

    def test_time_limit_is_a_neutral_final_event(self):
        result = self.play_detailed(seed=42, time_limit=30)
        end = result.events[-1]
        self.assertEqual((end.type, end.minute, end.score), ("time_limit", 30, (30, 50)))
        self.assertIsNone(end.team)
        self.assertIsNone(result.snitch_catcher)
        self.assertEqual(end.points, 0)
        self.assertEqual(result.duration, 30)

    def test_snitch_can_be_caught_on_the_last_minute_but_not_after_it(self):
        # With this draw the clock steps from minute 1 to minute 3.
        for limit, ending, catcher, score in (
            (2, "time_limit", None, (10, 0)),
            (3, "snitch_caught", "Denmark", (160, 0)),
        ):
            with self.subTest(limit=limit):
                result = self.play_detailed(seed=9, time_limit=limit)
                last = result.events[-1]
                self.assertEqual((last.minute, last.type, last.score), (limit, ending, score))
                self.assertEqual(result.snitch_catcher, catcher)

    def test_weather_break_must_finish_strictly_before_the_limit(self):
        # The same 14-minute water break would end at minute 55 in both games.
        exact = self.play_detailed(seed=37, time_limit=55)
        self.assertNotIn("weather_timeout", [event.type for event in exact.events])
        self.assertEqual([(e.minute, e.type) for e in exact.events[-2:]],
                         [(55, "goal"), (55, "time_limit")])

        spare = self.play_detailed(seed=37, time_limit=56)
        self.assertEqual([(e.minute, e.type) for e in spare.events[-3:]],
                         [(55, "weather_timeout"), (55, "save"), (56, "time_limit")])
        self.assertEqual(spare.events[-3].details, {"weather": "Sunny", "duration": 14})

    def test_snitch_catch_precedes_a_scheduled_weather_check(self):
        result = self.play_detailed(seed=318)
        self.assertIn("Water break: 12 minutes after every 16 attacks (Sunny)", result.random_factors)
        self.assertEqual(result.team1_stats.attacks + result.team2_stats.attacks, 16)
        self.assertNotIn("weather_timeout", [event.type for event in result.events])
        last = result.events[-1]
        self.assertEqual((last.minute, last.type, last.team, last.score),
                         (45, "snitch_caught", "Denmark", (180, 40)))

    def test_failed_snitch_roll_skips_the_seeker_draw(self):
        random.seed(9)
        state = MatchState(self.home, self.away)
        before = random.getstate()
        with patch("random.random", return_value=0.010) as draw:
            self.assertFalse(try_snitch_catch(state, (6, 4)))
        draw.assert_called_once_with()
        self.assertEqual(random.getstate(), before)
        self.assertEqual(state.events, [])

    def test_ineligible_weather_breaks_consume_no_randomness(self):
        random.seed(37)
        state = MatchState(self.home, self.away)
        interval = state.conditions.weather_break["per_attacks"]
        duration = state.conditions.weather_break["length"]
        state.minute = 41
        before = random.getstate()
        for attacks, limit in ((0, None), (interval - 1, None), (interval, 41 + duration)):
            with self.subTest(attacks=attacks, limit=limit):
                state.attack_number = attacks
                maybe_take_weather_break(state, limit)
                self.assertEqual(random.getstate(), before)
                self.assertEqual(state.minute, 41)
                self.assertEqual(state.events, [])

    def test_rain_delay_records_the_restart_before_the_attack(self):
        result = self.play_detailed(seed=105)
        index = next(i for i, event in enumerate(result.events) if event.type == "weather_timeout")
        delay, attack = result.events[index:index + 2]
        self.assertEqual(delay.description, "Lightning risk timeout for 42 min (Rainy).")
        self.assertEqual(delay.details, {"weather": "Rainy", "duration": 42})
        self.assertEqual((delay.minute, attack.minute, attack.type), (205, 205, "save"))

    def test_timeout_boosts_do_not_affect_a_penalty_on_the_same_attack(self):
        # Applying the new boosts immediately turns this saved penalty into a goal.
        result = self.play_detailed(seed=12)
        plays = [(e.type, e.team, e.score) for e in result.events if e.minute == 497]
        self.assertEqual(plays, [
            ("strategic_timeout", "South Korea", (340, 310)),
            ("penalty_saved", "Denmark", (340, 310)),
        ])

    def test_penalty_checks_reschedule_even_when_no_shot_is_awarded(self):
        state = MatchState(self.home, self.away)
        boosts = boosts_for_attack(state, [])
        # Check on attack 2, then 5. A roll of exactly 0.20 awards no shot.
        with patch("random.randint", side_effect=[2, 3, 1, 1]) as draws, \
                patch("random.random", side_effect=[0.20, 0.19, 0.0]) as chance:
            penalties = PenaltySchedule()
            for attack in range(1, 5):
                state.attack_number = attack
                penalties.after_attack(state, boosts)
            self.assertEqual(state.events, [])
            chance.assert_called_once_with()
            self.assertEqual(draws.call_count, 2)

            state.attack_number = 5
            penalties.after_attack(state, boosts)
            self.assertEqual([e.type for e in state.events], ["penalty_scored"])
            draws.assert_called_with(1, 10)

    def test_penalty_selection_with_and_without_referee_bias(self):
        for bias, roll, expected in (
            (None, 0.49, "Denmark"),
            (None, 0.50, "South Korea"),
            ("South Korea", 0.74, "South Korea"),
            ("South Korea", 0.75, "Denmark"),
            ("Denmark", 0.74, "Denmark"),
            ("Denmark", 0.75, "South Korea"),
        ):
            with self.subTest(bias=bias, roll=roll):
                state = MatchState(self.home, self.away)
                state.conditions = replace(state.conditions, referee_bias=bias)
                state.attack_number = 1
                with patch("random.randint", return_value=1), \
                        patch("random.random", side_effect=[0.0, roll]):
                    PenaltySchedule().after_attack(state, boosts_for_attack(state, []))
                self.assertEqual(state.events[0].team, expected)

    def test_penalty_roll_equal_to_chaser_skill_scores(self):
        result = self.play_detailed(seed=6)
        penalty = next(e for e in result.events if e.minute == 285 and e.type.startswith("penalty_"))
        self.assertEqual((penalty.type, penalty.team, penalty.score),
                         ("penalty_scored", "South Korea", (170, 160)))

    def test_penalty_shooter_is_chosen_before_capping_boosted_skills(self):
        # Both Chasers reach 10 after capping. Chaser 3 has the higher uncapped skill.
        random.seed(30)
        result = simulate_match_detailed(create_random_team("Home"), create_random_team("Away"))
        penalty = next(e for e in result.events if e.minute == 590 and e.type.startswith("penalty_"))
        self.assertEqual((penalty.type, penalty.team), ("penalty_saved", "Home"))
        self.assertEqual(penalty.details, {"chaser": "Chaser 3", "keeper": "Keeper 1"})

    def test_strategic_timeout_caller_when_trailing_leading_or_tied(self):
        for seed, score, caller in (
            (0, (60, 50), "South Korea"),
            (7, (30, 60), "South Korea"),
            (8, (50, 50), "Denmark"),
        ):
            with self.subTest(seed=seed):
                result = self.play_detailed(seed)
                timeout = next(e for e in result.events if e.type == "strategic_timeout")
                self.assertEqual((timeout.score, timeout.team), (score, caller))

    def test_long_match_keeps_the_timeout_cap_after_repeated_breaks(self):
        result = self.play_detailed(seed=70)
        durations = [e.details["duration"] for e in result.events if e.type == "strategic_timeout"]
        # Without the cap the eighth break lasts 1,327 minutes on this draw.
        self.assertEqual(durations[:8], [11, 18, 42, 116, 17, 432, 197, 21])
        self.assertLessEqual(max(durations), 600)

    def test_timed_match_only_draws_the_initial_timeout_check(self):
        state = MatchState(self.home, self.away)
        with patch("random.randint", return_value=10) as schedule:
            timeouts = StrategicTimeouts(time_limit=240)
            before = random.getstate()
            state.attack_number = 10
            timeouts.after_attack(state)
        schedule.assert_called_once_with(10, 20)
        self.assertEqual(random.getstate(), before)
        self.assertEqual(state.events, [])

    def test_missed_timeout_check_reschedules_without_extending_the_break_limit(self):
        state = MatchState(self.home, self.away)
        with patch("random.randint", side_effect=[10, 12]) as schedule, patch("random.random", return_value=0.20):
            timeouts = StrategicTimeouts(time_limit=None)
            state.attack_number = 10
            timeouts.after_attack(state)
            self.assertEqual(schedule.call_count, 2)
        self.assertEqual(state.events, [])
        state.attack_number = 22
        with patch("random.random", return_value=0.19), patch("random.randint", side_effect=lambda a, b: b):
            timeouts.after_attack(state)
        self.assertEqual(state.events[-1].details["duration"], 15)

    def test_timeout_boosts_start_next_attack_and_expire_independently(self):
        state = MatchState(self.home, self.away)
        home, away = state.teams
        state.record_attack(home, away, scored=True)
        state.attack_number = 10
        # The trailing team calls. Its boost lasts five attacks and its opponent's lasts ten.
        with patch("random.randint", side_effect=[10, 5, 10, 8, 10]), patch("random.random", return_value=0.1):
            timeouts = StrategicTimeouts(time_limit=None)
            timeouts.after_attack(state)
        for attack, caller, opponent in ((10, 0, 0), (11, 2, 1), (15, 2, 1),
                                         (16, 0, 1), (20, 0, 1), (21, 0, 0)):
            with self.subTest(attack=attack):
                state.attack_number = attack
                self.assertEqual(boosts_for_attack(state, timeouts.boosts), {away: caller, home: opponent})

    def test_attack_matching_the_scoring_threshold_is_saved(self):
        result = self.play_detailed(seed=16)
        play = next(e for e in result.events if e.minute == 13)
        self.assertEqual((play.type, play.team, play.score), ("save", "South Korea", (0, 20)))

    def test_defender_keeps_the_boost_through_its_last_attack(self):
        result = self.play_detailed(seed=12)
        index = next(i for i, e in enumerate(result.events)
                     if e.type == "strategic_timeout" and e.minute == 447)
        timeout = result.events[index]
        self.assertEqual((timeout.team, timeout.details["calling_attacks"]), ("South Korea", 6))
        attacks = [e for e in result.events[index + 1:] if e.type in ("goal", "save")]
        last = attacks[5]
        self.assertEqual((last.minute, last.type, last.team), (461, "save", "South Korea"))

    def test_referee_and_weather_events_have_playback_data(self):
        events = self.play_detailed(seed=4).events
        bias = next(e for e in events if e.type == "referee_bias")
        self.assertEqual((bias.minute, bias.team), (6, "South Korea"))
        timeout = next(e for e in events if e.type == "weather_timeout")
        self.assertIsNone(timeout.team)
        self.assertEqual(timeout.details, {"weather": "Cloudy", "duration": 22})

    def test_referee_only_rolls_to_steal_when_the_favored_team_defends(self):
        for roll, stolen, attacks in (
            (None, False, (0, 1)),  # South Korea already has possession.
            (0.20, False, (1, 0)),
            (0.19, True, (0, 1)),
        ):
            with self.subTest(roll=roll):
                random.seed(4)
                state = MatchState(self.home, self.away)
                home, away = state.teams
                self.assertIs(state.favored_team, away)
                state.attack_number = 1
                sides = (away, home) if roll is None else (home, away)
                with patch("random.choice", return_value=sides), patch("random.random", return_value=roll) as draw:
                    play_attack(state, boosts_for_attack(state, []))
                self.assertEqual(draw.call_count, 0 if roll is None else 1)
                self.assertEqual(state.events[0].type == "referee_bias", stolen)
                report = state.result()
                self.assertEqual((report.team1_stats.attacks, report.team2_stats.attacks), attacks)

    def test_saved_penalty_and_strategic_boosts_are_recorded(self):
        result = self.play_detailed(seed=7)
        saved = [e for e in result.events if e.type == "penalty_saved"]
        self.assertEqual([e.team for e in saved], ["Denmark", "Denmark"])
        timeout = next(e for e in result.events if e.type == "strategic_timeout")
        self.assertEqual(timeout.team, "South Korea")
        self.assertEqual(timeout.details, {
            "duration": 8, "calling_boost": 2, "calling_attacks": 6,
            "opponent_boost": 1, "opponent_attacks": 10,
        })

    def test_json_export_includes_events_stats_and_factors(self):
        result = self.play_detailed(seed=42)
        data = json.loads(json.dumps(result.to_dict()))
        self.assertEqual(data["events"][-1]["score"], [30, 210])
        self.assertEqual(data["team1_stats"]["goals"], 3)
        self.assertTrue(any(f.startswith("Weather:") for f in data["random_factors"]))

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

    def test_rematch_leaves_the_previous_report_intact(self):
        first = self.play_detailed(seed=7)
        snapshot = first.to_dict()
        second = simulate_match_detailed(self.home, self.away, time_limit=30)
        self.assertIsNot(first.events, second.events)
        self.assertIsNot(first.team1_stats, second.team1_stats)
        self.assertIsNot(first.team2_stats, second.team2_stats)
        self.assertEqual(first.to_dict(), snapshot)
        self.assertEqual([self.home.to_dict(), self.away.to_dict()], self.rosters)

    def test_match_preparation_sums_effects_before_clamping_private_skills(self):
        def conditions(home, away):
            deltas = {id(player): [] for player in home.players + away.players}
            deltas[id(home.players[0])] = [10, -10]
            deltas[id(home.players[1])] = [10]
            deltas[id(away.players[0])] = [-10]
            return deltas, [], None, (1, 5), []

        with patch("engine.match_state.apply_all_factors", side_effect=conditions):
            home, away = MatchState(self.home, self.away).teams
        self.assertEqual(home.players[0].skill, self.home.players[0].skill)
        self.assertEqual(home.players[1].skill, 10)
        self.assertEqual(away.players[0].skill, 1)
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
