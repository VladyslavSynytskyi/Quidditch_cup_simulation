import copy
import json
import random
import unittest
from itertools import product

from web.python.bridge import MatchSetup, random_roster
from web.python.house_cup import HOUSES, HouseCupSession


IDS = list(HOUSES)


def command(session, action, **fields):
    return json.loads(session.command_json(json.dumps(dict(action=action, **fields))))


def start(session, links=()):
    mode = "mine" if links else "temporary"
    draft = command(session, "setup", mode=mode, linkedIds=links)
    return command(session, "start", cupId=draft["cupId"])["cupId"]


def save_houses(session, keys):
    teams = [dict(random_roster(HOUSES[k]).to_dict(), badge="country:KOR") for k in keys]
    for team in teams:
        team["players"][0]["name"] = "Captain"
    session.fixture.import_teams_json(json.dumps({"teams": teams, "collectionOnly": True}))


class TournamentFileTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        self.source = HouseCupSession(MatchSetup())
        self.target = HouseCupSession(MatchSetup())
        random.seed(2)

    def test_every_watch_and_simulate_order_survives_a_midpoint_restore(self):
        # Compare all 64 paths with one uninterrupted cup using the same draws.
        random.seed(6)
        key = start(self.source)
        kickoff = command(self.source, "export", cupId=key)["snapshot"]
        initial = random.getstate()
        command(self.source, "finish-cup", cupId=key, fixtureNumber=1, confirmed=True)
        reference = command(self.source, "export", cupId=key)["snapshot"]
        final = random.getstate()
        for choices in product(("watch-next", "simulate-next"), repeat=6):
            with self.subTest(choices=choices):
                random.setstate(initial)
                cup = command(self.target, "restore", snapshot=kickoff)
                for number, action in enumerate(choices, 1):
                    fields = dict(cupId=cup["cupId"], fixtureNumber=number)
                    result = command(self.target, action, **fields)
                    if action == "watch-next":
                        self.assertEqual(result["recording"], reference["results"][number - 1])
                        result = command(self.target, "finish-watched", **fields)
                    cup = result
                    if number == 3:
                        saved = command(self.target, "export", cupId=cup["cupId"])["snapshot"]
                        cup = command(self.target, "restore", snapshot=saved, cupId=cup["cupId"], confirmed=True)
                        self.assertEqual(cup["nextFixture"]["fixtureNumber"], 4)
                for field in ("standings", "champion", "schedule", "nextFixture"):
                    self.assertEqual(cup[field], reference[field])
                self.assertEqual(random.getstate(), final)
                command(self.target, "discard", cupId=cup["cupId"])

    def test_round_trip_every_boundary_and_continue_without_rerolling(self):
        key = start(self.source)
        for count in range(7):
            with self.subTest(completed=count):
                if count:
                    command(self.source, "simulate-next", cupId=key, fixtureNumber=count)
                state = random.getstate()
                data = command(self.source, "export", cupId=key)["snapshot"]
                self.assertEqual(len(data["results"]), count)
                self.assertNotIn("cupId", data)
                self.assertNotIn("lockedIds", data)
                self.assertEqual(command(self.target, "preview", snapshot=data)["preview"]["schedule"], data["schedule"])
                restored = command(self.target, "restore", snapshot=data)
                target_key = restored["cupId"]
                self.assertEqual(command(self.target, "export", cupId=target_key)["snapshot"], data)
                for number, result in enumerate(data["results"], 1):
                    replay = command(self.target, "recording", cupId=target_key, fixtureNumber=number)
                    self.assertEqual(replay["recording"], result)
                self.assertEqual(random.getstate(), state)
                if count < 6:
                    self.assertEqual(restored["nextFixture"]["fixtureNumber"], count + 1)
                    command(self.target, "simulate-next", cupId=target_key, fixtureNumber=count + 1)
                    updated = command(self.target, "export", cupId=target_key)["snapshot"]
                    self.assertEqual(updated["results"][:-1], data["results"])
                    self.assertNotEqual(random.getstate(), state)
                    # Keep the reference cup on its own controlled random sequence.
                    random.setstate(state)
                else:
                    self.assertEqual(restored["champion"], data["standings"][0]["name"])
                    self.assertIsNone(restored["nextFixture"])
                command(self.target, "discard", cupId=target_key, confirmed=True)

    def test_restart_same_checkpoint_and_reject_stale_requests(self):
        key = start(self.source)
        for number in range(1, 4):
            command(self.source, "simulate-next", cupId=key, fixtureNumber=number)
        data = command(self.source, "export", cupId=key)["snapshot"]
        command(self.source, "finish-cup", cupId=key, fixtureNumber=4, confirmed=True)
        with self.assertRaises(ValueError):
            command(self.source, "restore", snapshot=data, cupId=key)
        state = random.getstate()
        resumed = command(self.source, "restore", snapshot=data, cupId=key, confirmed=True)
        self.assertNotEqual(resumed["cupId"], key)
        self.assertEqual(resumed["nextFixture"]["fixtureNumber"], 4)
        with self.assertRaises(ValueError):
            command(self.source, "restore", snapshot=data, cupId=key, confirmed=True)
        self.assertEqual(random.getstate(), state)
        self.assertEqual(command(self.source, "export", cupId=resumed["cupId"])["snapshot"], data)

    def test_draft_watched_and_replayed_matches_cannot_be_saved(self):
        key = command(self.source, "setup", mode="temporary")["cupId"]
        with self.assertRaises(ValueError):
            command(self.source, "export", cupId=key)
        command(self.source, "start", cupId=key)
        data = command(self.source, "export", cupId=key)["snapshot"]
        fields = dict(cupId=key, fixtureNumber=1)
        for action, finish in (("watch-next", "finish-watched"), ("replay", "end-replay")):
            recording = command(self.source, action, **fields)
            before = command(self.source, "status")
            state = random.getstate()
            for blocked in ("export", "preview", "restore", "finish-cup", "discard"):
                with self.subTest(blocked=blocked, action=action), self.assertRaises(ValueError):
                    command(self.source, blocked, snapshot=data, confirmed=True, **fields)
            with self.assertRaises(ValueError):
                command(self.source, finish, cupId=key, fixtureNumber=2)
            self.assertEqual(command(self.source, "status"), before)
            command(self.source, finish, **fields)
            data = command(self.source, "export", cupId=key)["snapshot"]
            self.assertEqual(data["results"], [recording["recording"]])
            self.assertEqual(random.getstate(), state)

    def test_link_choices_are_explicit_and_respect_locks_and_private_houses(self):
        save_houses(self.source, IDS[:3])
        key = start(self.source, IDS[:3])
        data = command(self.source, "export", cupId=key)["snapshot"]
        fixture = self.target.fixture
        teams = copy.deepcopy(data["lineups"][:2])
        teams[1]["badge"] = IDS[3]
        fixture.import_teams_json(json.dumps({"teams": teams}))
        before = fixture.setup_json()
        preview = command(self.target, "preview", snapshot=data)["preview"]
        links = {IDS[0]: "link", IDS[1]: "replace", IDS[2]: "save"}
        self.assertEqual(preview["linkOptions"], {**links, IDS[3]: "save"})
        fixture.locked = True
        self.assertEqual(command(self.target, "preview", snapshot=data)["preview"]["linkOptions"][IDS[1]], "locked")
        with self.assertRaises(ValueError):
            command(self.target, "restore", snapshot=data, links=links)
        fixture.locked = False
        for invalid in ({IDS[0]: "replace"}, {IDS[1]: "link"}, {IDS[1]: "save"}, {IDS[3]: "replace"}):
            with self.assertRaises(ValueError):
                command(self.target, "restore", snapshot=data, links=invalid)
        local = command(self.target, "restore", snapshot=data)
        self.assertEqual(local["lockedIds"], [])
        self.assertEqual(local["selectedIds"], [])
        self.assertEqual(fixture.setup_json(), before)
        self.assertEqual(fixture.house_badges[IDS[1]], IDS[3])
        restored = command(self.target, "restore", snapshot=data, links=links,
                           cupId=local["cupId"], confirmed=True)
        self.assertEqual(restored["lockedIds"], sorted(links))
        self.assertEqual(len(restored["entries"]), 2)
        self.assertEqual(fixture.house_badges[IDS[1]], "country:KOR")
        self.assertEqual(restored["teams"][1]["players"], data["lineups"][1]["players"])
        with self.assertRaises(ValueError):
            fixture.remove_team_json(json.dumps({"id": IDS[2]}))
        command(self.source, "finish-cup", cupId=key, fixtureNumber=1, confirmed=True)
        complete = command(self.source, "export", cupId=key)["snapshot"]
        self.assertEqual(command(self.target, "preview", snapshot=complete)["preview"]["linkOptions"],
                         {**dict.fromkeys(IDS[:3], "link"), IDS[3]: "save"})
        state = fixture.setup_json()
        archive = command(self.target, "restore", snapshot=complete, cupId=restored["cupId"], confirmed=True)
        self.assertEqual(archive["lockedIds"], [])
        self.assertFalse(fixture.cup_locked)
        self.assertEqual(fixture.setup_json(), state)

    def test_import_of_temporary_houses_can_save_replace_or_link_at_any_stage(self):
        key = start(self.source)
        command(self.source, "simulate-next", cupId=key, fixtureNumber=1)
        partial = command(self.source, "export", cupId=key)["snapshot"]
        command(self.source, "finish-cup", cupId=key, fixtureNumber=2, confirmed=True)
        complete = command(self.source, "export", cupId=key)["snapshot"]
        for data in (partial, complete):
            with self.subTest(completed=len(data["results"])):
                fixture = MatchSetup()
                session = HouseCupSession(fixture)
                teams = copy.deepcopy(data["lineups"][:2])
                teams[1]["badge"] = "country:KOR"
                fixture.import_teams_json(json.dumps({"teams": teams}))
                state = random.getstate()
                before = fixture.setup_json()
                options = command(session, "preview", snapshot=data)["preview"]["linkOptions"]
                self.assertEqual(options, {IDS[0]: "link", IDS[1]: "replace", IDS[2]: "save", IDS[3]: "save"})
                local = command(session, "restore", snapshot=data)
                self.assertEqual(fixture.setup_json(), before)
                self.assertEqual(local["lockedIds"], [])
                self.assertEqual(fixture.house_badges[IDS[1]], "country:KOR")

                choices = {k: options[k] for k in IDS[:3]}
                restored = command(session, "restore", snapshot=data, links=choices,
                                   cupId=local["cupId"], confirmed=True)
                self.assertEqual(restored["selectedIds"], sorted(choices))
                self.assertEqual(restored["lockedIds"], sorted(choices) if data["nextFixture"] else [])
                self.assertEqual(fixture.cup_links, set(restored["lockedIds"]))
                self.assertEqual(set(fixture.rosters), set(choices))
                self.assertIsNone(fixture.house_badges[IDS[1]])
                for slot in data["lineups"][:3]:
                    self.assertEqual(fixture.rosters[slot["id"]].to_dict()["players"], slot["players"])
                self.assertEqual(command(session, "export", cupId=restored["cupId"])["snapshot"], data)
                self.assertEqual(random.getstate(), state)
                if data["nextFixture"]:
                    command(session, "finish-cup", cupId=restored["cupId"], fixtureNumber=2, confirmed=True)
                for key in choices:
                    fixture.remove_team_json(json.dumps({"id": key}))

    def test_bad_files_cannot_replace_live_progress_or_touch_exhibition(self):
        key = start(self.source)
        command(self.source, "finish-cup", cupId=key, fixtureNumber=1, confirmed=True)
        data = command(self.source, "export", cupId=key)["snapshot"]
        save_houses(self.target, IDS[:1])
        active = start(self.target, IDS[:1])
        command(self.target, "simulate-next", cupId=active, fixtureNumber=1)
        before = command(self.target, "export", cupId=active)
        fixture = self.target.fixture.setup_json()
        state = random.getstate()
        # Edit a fresh copy for each rejection, including event-specific details.
        cases = [
            ("type", "teams"), ("format", "world-cup"), ("rules", "other"), ("version", True),
            ("version", 2), ("houseOrder.1", "Gryffindor"), ("mode", "invalid"),
            ("lineups.0.id", IDS[1]), ("lineups.0.source", "linked"), ("lineups.0.players.0.skill", 11),
            ("lineups.0.players.0.role", "Keeper"), ("lineups.0.badge", "data:image/png;base64,iVBORw0KGgoAAA=="),
            ("lineups.0.badge", "country:BAD"), ("schedule.1.team1", "X"), ("schedule.4.score", [0, 0]),
            ("standings.0.points", 10), ("nextFixture", data["schedule"][0]), ("champion", None),
            ("results", data["results"][1:]), ("results.0", None), ("results.0.team1_score", -1),
            ("results.0.duration", 0), ("results.0.snitch_catcher", None), ("results.0.team1_stats.saves", -1),
            ("results.0.random_factors", [1] * 9), ("results.0.events", []),
            ("results.0.events.0.minute", 9999), ("results.0.events.0.team", "unknown"),
            ("results.0.events.0.type", "time_limit"), ("results.0.events.0.points", True),
            ("results.0.events.0.score", [5000, 0]), ("results.0.events.-1.type", "goal"),
            ("results.0.events.0.description", None),
        ]
        for kind, field in (("penalty_saved", "keeper"), ("strategic_timeout", "duration"),
                            ("weather_timeout", "weather")):
            path = next(f"results.{i}.events.{j}.details.{field}" for i, game in enumerate(data["results"])
                        for j, event in enumerate(game["events"]) if event["type"] == kind)
            cases.append((path, None))
        for path, value in cases:
            with self.subTest(path=path):
                broken = copy.deepcopy(data)
                parts = path.split(".")
                parent = broken
                for part in parts[:-1]:
                    parent = parent[int(part)] if isinstance(parent, list) else parent[part]
                parent[int(parts[-1]) if isinstance(parent, list) else parts[-1]] = value
                with self.assertRaises(ValueError):
                    command(self.target, "restore", snapshot=broken, confirmed=True, cupId=active)
        self.assertEqual(command(self.target, "export", cupId=active), before)
        self.assertEqual(self.target.fixture.setup_json(), fixture)
        self.assertEqual(self.target.fixture.cup_links, {IDS[0]})
        self.assertTrue(self.target.fixture.cup_locked)
        self.assertEqual(random.getstate(), state)
