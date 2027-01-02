"""Exercise the JSON interface used by web/js/engine.js for both cups."""

import json
import random
import unittest

from web.python.bridge import MatchSetup
from web.python.house_cup import HouseCupSession
from web.python.world_cup import WorldCupSession


def send(session, action, **fields):
    payload = json.dumps(dict(action=action, **fields))
    return json.loads(session.command_json(payload, report_file_errors=True))


def start_linked(session_type):
    session = session_type(MatchSetup())
    options = {} if session_type is HouseCupSession else {"size": 16, "rules": "canon"}
    draft = send(session, "setup", mode="mine", **options)
    key = draft["cupId"]
    slot = draft["lineups"][0]
    send(session, "edit", cupId=key, id=slot["id"], players=slot["players"],
         save=True, replaceId=slot["id"])
    return session, send(session, "start", cupId=key)


class CupCommandTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        random.seed(42)

    def check_playback(self, session, status, lineups):
        key = status["cupId"]
        self.assertEqual(send(session, "status"), status)
        self.assertEqual(send(session, "lineups", cupId=key), lineups)
        self.assertEqual(session.fixture.cup_locks, set(status["lockedIds"]))
        with self.assertRaises(ValueError):
            send(session, "export", cupId=key)
        with self.assertRaises(ValueError):
            send(session, "lineups", cupId=key + 1)

    def test_watching_and_replaying_allow_reading_frozen_lineups(self):
        for kind in (HouseCupSession, WorldCupSession):
            with self.subTest(cup=kind.__name__):
                session, before = start_linked(kind)
                key = before["cupId"]
                lineups = send(session, "lineups", cupId=key)
                self.assertEqual(before["lockedIds"], [lineups["lineups"][0]["id"]])
                game = dict(cupId=key, fixtureNumber=1)
                watched = send(session, "watch-next", **game)
                state = random.getstate()
                self.check_playback(session, before, lineups)
                after = send(session, "finish-watched", **game, recording={})
                self.assertEqual(send(session, "replay", **game), watched)
                with self.assertRaises(ValueError):
                    send(session, "end-replay", cupId=key, fixtureNumber=2)
                self.check_playback(session, after, lineups)
                self.assertEqual(send(session, "end-replay", **game), {"cupId": key})
                saved = send(session, "export", cupId=key)["snapshot"]
                self.assertEqual(saved["results"], [watched["recording"]])
                self.assertEqual(random.getstate(), state)

    def test_recording_checks_scores_before_statistics_and_final_result(self):
        for kind in (HouseCupSession, WorldCupSession):
            with self.subTest(cup=kind.__name__):
                session, start = start_linked(kind)
                key = start["cupId"]
                send(session, "simulate-next", cupId=key, fixtureNumber=1)
                data = send(session, "export", cupId=key)["snapshot"]
                match = data["results"][0]
                # Accumulate defects in reverse order. Equal-valued floats are invalid.
                for target, field, error in (
                    (match, "duration", "Match result does not match the recording."),
                    (match["team2_stats"], "attacks", "Match statistics do not match the recording."),
                    (match["events"][0]["score"], 0, "Event score does not match the plays."),
                ):
                    target[field] = float(target[field])
                    self.assertEqual(send(session, "preview", snapshot=data), {"fileError": "Match 1: " + error})

    def test_canon_group_clock_rejects_illegal_plays_before_checking_details(self):
        session, start = start_linked(WorldCupSession)
        key = start["cupId"]
        send(session, "simulate-next", cupId=key, fixtureNumber=1)
        data = send(session, "export", cupId=key)["snapshot"]
        match = data["results"][0]
        last = match["events"][-1]
        for kind, minute, team in (
            ("weather_timeout", 240, None),
            ("strategic_timeout", 120, match["team1"]),
            ("snitch_caught", 241, match["team2"]),
        ):
            with self.subTest(kind=kind):
                last.update(type=kind, minute=minute, team=team)
                self.assertEqual(send(session, "preview", snapshot=data),
                                 {"fileError": "Match 1: Invalid play for a timed group match."})
        last.update(type="time_limit", minute=239, team=None)
        self.assertEqual(send(session, "preview", snapshot=data),
                         {"fileError": "Match 1: This match cannot expire at that time."})

    def test_bad_second_recording_reports_the_fixture_without_replacing_a_live_cup(self):
        for kind in (HouseCupSession, WorldCupSession):
            with self.subTest(cup=kind.__name__):
                session, start = start_linked(kind)
                key = start["cupId"]
                for number in (1, 2):
                    send(session, "simulate-next", cupId=key, fixtureNumber=number)
                before = send(session, "export", cupId=key)
                fixture = session.fixture.setup_json()
                state = random.getstate()
                broken = send(session, "export", cupId=key)["snapshot"]
                last = broken["results"][1]["events"][-1]
                # JSON floats compare equal to integers but are invalid point values.
                last["points"] = float(last["points"])
                for action in ("preview", "restore"):
                    response = send(session, action, snapshot=broken, confirmed=True, cupId=key)
                    self.assertEqual(response, {"fileError": "Match 2: Event score does not match the plays."})
                self.assertEqual(send(session, "export", cupId=key), before)
                self.assertEqual(session.fixture.setup_json(), fixture)
                self.assertEqual(session.fixture.cup_locks, set(start["lockedIds"]))
                self.assertEqual(random.getstate(), state)
