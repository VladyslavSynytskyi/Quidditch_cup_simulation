import copy
import json
import random
import unittest
from pathlib import Path

from web.python.bridge import MatchSetup
from web.python.house_cup import HouseCupSession
from web.python.world_cup import WorldCupSession


def command(session, action, **fields):
    return json.loads(session.command_json(json.dumps(dict(action=action, **fields))))


def export(session):
    return command(session, "export", cupId=session.cup_id)["snapshot"]


class WorldCupFileTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        self.source = WorldCupSession(MatchSetup())
        self.fixture = MatchSetup()
        self.target = WorldCupSession(self.fixture)
        random.seed(1)

    def mixed_draw(self, rules="canon"):
        draft = command(self.source, "setup", mode="mine", rules=rules, size=16)
        clubs = [dict(draft["lineups"][0], name="Owls", badge="house:hufflepuff"),
                 dict(draft["lineups"][1], name="Café", badge="country:DNK")]
        self.source.fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": clubs}))
        groups = draft["groups"]
        groups[0][:3] = ["custom:1", "house:gryffindor", "custom:2"]
        updated = command(self.source, "update-draw", groups=groups, linkedIds=["custom:1", "custom:2"],
                          cupId=draft["cupId"])
        command(self.source, "start", cupId=updated["cupId"])
        command(self.source, "simulate-next", cupId=updated["cupId"], fixtureNumber=1)
        return export(self.source)

    def test_european_cup_example_starts_at_kickoff_and_matches_the_club_file(self):
        root = Path(__file__).resolve().parents[1]
        clubs = json.loads((root / "European-Clubs-16.json").read_text(encoding="utf-8"))
        cup = json.loads((root / "European-Clubs-Cup.json").read_text(encoding="utf-8"))
        self.assertEqual(len(clubs), 16)
        command(self.source, "restore", snapshot=cup)
        self.assertEqual(export(self.source), cup)
        self.assertEqual(cup["played"], 0)
        self.assertEqual(cup["nextFixture"]["fixtureNumber"], 1)

        self.fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": clubs}))
        preview = command(self.target, "preview", snapshot=cup)["preview"]
        self.assertEqual(preview["linkOptions"], {slot["id"]: "link" for slot in cup["lineups"]})

    def test_club_links_resolve_by_name_across_sessions_and_keep_the_original_file_ids(self):
        data = self.mixed_draw()
        club = data["lineups"][0]
        self.fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": [dict(club, name="Falcons")]}))
        preview = command(self.target, "preview", snapshot=data)["preview"]
        self.assertEqual(preview["linkOptions"]["custom:1"], "save")
        self.assertIsNone(preview["localIds"]["custom:1"])
        restored = command(self.target, "restore", snapshot=data, links={"custom:1": "save"})
        self.assertEqual(restored["selectedIds"], ["custom:1"])
        self.assertEqual(restored["lockedIds"], ["custom:2"])
        self.assertEqual(self.fixture.catalogue["custom:1"].name, "Falcons")
        self.assertEqual(self.fixture.catalogue["custom:2"].name, "Owls")
        self.assertEqual(self.fixture.badges["custom:2"], club["badge"])
        self.assertEqual(export(self.target), data)
        self.assertEqual(command(self.target, "preview", snapshot=data)["preview"]["linkOptions"]["custom:1"], "link")

    def test_swapped_local_ids_link_and_replace_only_the_selected_names(self):
        data = self.mixed_draw()
        owls, house, cafe = data["lineups"][:3]
        self.fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": [
            dict(cafe, name="CAFE\u0301", badge=None), dict(owls, name="OWLS"), house]}))
        shared = HouseCupSession(self.fixture)
        cid = command(shared, "setup", mode="mine", linkedIds=[house["id"]])["cupId"]
        command(shared, "start", cupId=cid)
        preview = command(self.target, "preview", snapshot=data)["preview"]
        choices = {owls["id"]: "link", cafe["id"]: "replace", house["id"]: "link"}
        self.assertEqual(preview["localIds"][cafe["id"]], "custom:1")
        self.assertEqual(preview["localIds"][owls["id"]], "custom:2")
        self.assertEqual({key: preview["linkOptions"][key] for key in choices}, choices)
        self.fixture.select_json(json.dumps(["custom:1", "custom:2"]))
        self.fixture.locked = True
        with self.assertRaises(ValueError):
            command(self.target, "restore", snapshot=data, links=choices)
        self.assertIsNone(self.fixture.badges["custom:1"])
        self.fixture.locked = False
        resumed = command(self.target, "restore", snapshot=data, links=choices)
        self.assertEqual(resumed["teams"][0]["name"], "CAFE\u0301")
        self.assertEqual(self.fixture.badges["custom:1"], cafe["badge"])
        self.assertEqual(self.fixture.badges["custom:2"], owls["badge"])
        self.assertEqual(export(self.target), data)
        command(self.target, "discard", cupId=resumed["cupId"], confirmed=True)
        self.assertEqual(self.fixture.cup_locks, {house["id"]})

    def test_mixed_draw_resume_through_knockouts_and_final_keeps_clubs_private(self):
        for rules in ("canon", "fifa"):
            data = self.mixed_draw(rules)
            for action in ("simulate-groups", "simulate-next", "finish-cup"):
                with self.subTest(rules=rules, action=action):
                    restored = command(self.target, "restore", snapshot=data)
                    self.assertFalse(restored["lockedIds"])
                    self.assertEqual(export(self.target), data)
                    args = dict(confirmed=True, fixtureNumber=data["played"] + 1)
                    state = random.getstate()
                    command(self.source, action, cupId=self.source.cup_id, **args)
                    random.setstate(state)
                    command(self.target, action, cupId=restored["cupId"], **args)
                    data = export(self.source)
                    self.assertEqual(export(self.target), data)
                    command(self.target, "discard", cupId=restored["cupId"], confirmed=True)
            self.assertNotIn("custom:1", self.fixture.catalogue)
            archive = command(self.target, "restore", snapshot=data)
            self.assertEqual(archive["champion"], data["champion"])
            self.assertEqual(export(self.target), data)
            for session in (self.source, self.target):
                command(session, "discard", cupId=session.cup_id)

    def test_invalid_mixed_draw_cannot_replace_the_open_cup_or_save_any_clubs(self):
        data = self.mixed_draw()
        cid = command(self.target, "start", size=16, rules="fifa")["cupId"]
        before = export(self.target)
        collection = self.fixture.setup_json()
        for field, value in [("id", "custom:2"), ("id", "custom:01"), ("id", ["custom:1"]),
                             ("name", "CAFE\u0301"), ("name", "gRyFfiNDOr"), ("name", "DENMARK"),
                             ("name", " Owls "), ("name", "X" * 61), ("name", None),
                             ("source", "private"), ("badge", "custom:1")]:
            with self.subTest(field=field, value=value):
                bad = copy.deepcopy(data)
                bad["lineups"][0][field] = value
                for action in ("preview", "restore"):
                    request = dict(action=action, snapshot=bad, confirmed=True, cupId=cid, links={"custom:2": "save"})
                    response = self.target.command_json(json.dumps(request), report_file_errors=True)
                    self.assertIn("fileError", json.loads(response))
        self.assertEqual(export(self.target), before)
        self.assertEqual(self.fixture.setup_json(), collection)
        self.assertFalse(self.fixture.cup_locks)

    def test_all_formats_resume_the_same_draw_and_finish_like_uninterrupted_play(self):
        for size in (16, 32, 64):
            for rules in ("canon", "fifa"):
                with self.subTest(size=size, rules=rules):
                    source = self.source
                    cup = command(source, "start", size=size, rules=rules)
                    key = cup["cupId"]
                    for action in ("simulate-next", "simulate-groups", "simulate-next", "finish-cup"):
                        data = export(source)
                        state = random.getstate()
                        self.assertNotIn("cupId", data)
                        self.assertNotIn("lockedIds", data)
                        self.assertNotIn("previousRanks", data)
                        self.assertEqual(len(data["results"]), cup["played"])
                        restored = command(self.target, "restore", snapshot=data)
                        self.assertEqual(export(self.target), data)
                        self.assertEqual(restored["rounds"], cup["rounds"])
                        self.assertEqual(restored["previousRanks"], cup["previousRanks"])
                        self.assertEqual(restored["nextFixture"], cup["nextFixture"])
                        self.assertEqual(random.getstate(), state)
                        args = dict(fixtureNumber=cup["played"] + 1, confirmed=True)
                        cup = command(source, action, cupId=key, **args)
                        after = random.getstate()
                        random.setstate(state)
                        resumed = command(self.target, action, cupId=restored["cupId"], **args)
                        self.assertEqual(random.getstate(), after)
                        self.assertEqual(resumed, dict(cup, cupId=restored["cupId"]))
                        command(self.target, "discard", cupId=restored["cupId"], confirmed=True)
                    archive = export(source)
                    final = command(self.target, "restore", snapshot=archive)
                    self.assertEqual(final["champion"], cup["champion"])
                    self.assertIsNone(final["nextFixture"])
                    self.assertEqual(export(self.target), archive)
                    for session in (source, self.target):
                        command(session, "discard", cupId=session.cup_id)

    def test_edited_draw_ignores_only_the_automatic_quota_and_resumes_in_order(self):
        draft = command(self.source, "setup", mode="temporary", size=16, rules="canon")
        europe = [entry.id for entry in self.fixture.catalogue.values() if entry.continent == "Europe"][:16]
        groups = [europe[i:i + 4] for i in range(0, 16, 4)]
        changed = command(self.source, "update-draw", cupId=draft["cupId"], groups=groups)
        key = changed["cupId"]
        command(self.source, "start", cupId=key)
        before = command(self.source, "simulate-next", cupId=key, fixtureNumber=1)
        data = export(self.source)
        self.assertEqual((data["version"], data["draw"]), (2, "custom"))
        self.assertEqual([slot["id"] for slot in data["lineups"]], europe)
        automatic = dict(data, version=1)
        del automatic["draw"]
        with self.assertRaisesRegex(ValueError, "continent allocation"):
            command(self.target, "restore", snapshot=automatic)
        for invalid in [dict(data, draw="unknown"), dict(data, version=3),
                        dict(data, lineups=[data["lineups"][1], *data["lineups"][1:]]),
                        dict(data, played=0)]:
            with self.assertRaises(ValueError):
                command(self.target, "restore", snapshot=invalid)
        restored = command(self.target, "restore", snapshot=data)
        self.assertEqual(restored["nextFixture"], before["nextFixture"])
        self.assertEqual(restored["rounds"], before["rounds"])
        self.assertEqual(export(self.target), data)

    def test_canon_expiry_and_tied_semifinal_keep_their_recordings(self):
        for seed in (1, 49):
            random.seed(seed)
            command(self.source, "start", size=16, rules="canon")
            command(self.source, "finish-cup", cupId=self.source.cup_id, fixtureNumber=1, confirmed=True)
            data = export(self.source)
            if seed == 1:
                index = next(i for i, game in enumerate(data["results"])
                             if game["events"][-1]["type"] == "time_limit" and game["events"][-2]["minute"] == 240)
            else:
                index = 25
                semi = data["results"][index]
                self.assertEqual(semi["team1_score"], semi["team2_score"])
                self.assertEqual(data["results"][-1]["team2"], semi["snitch_catcher"])
            cup = command(self.target, "restore", snapshot=data)
            replay = command(self.target, "replay", cupId=cup["cupId"], fixtureNumber=index + 1)
            self.assertEqual(replay["recording"], data["results"][index])
            command(self.target, "end-replay", cupId=cup["cupId"], fixtureNumber=index + 1)
            for session in (self.source, self.target):
                command(session, "discard", cupId=session.cup_id)

    def test_export_and_import_require_a_break_between_games(self):
        draft = command(self.source, "setup", mode="temporary", size=16, rules="fifa")
        key = draft["cupId"]
        with self.assertRaises(ValueError):
            export(self.source)
        command(self.source, "start", cupId=key)
        data = export(self.source)
        for action, finish in (("watch-next", "finish-watched"), ("replay", "end-replay")):
            command(self.source, action, cupId=key, fixtureNumber=1)
            for blocked in ("export", "preview", "restore"):
                with self.assertRaises(ValueError):
                    command(self.source, blocked, snapshot=data, cupId=key, confirmed=True)
            command(self.source, finish, cupId=key, fixtureNumber=1)
        self.assertEqual(len(export(self.source)["results"]), 1)

    def test_preview_choices_rechecked_and_only_selected_countries_locked(self):
        command(self.source, "start", size=16, rules="fifa")
        data = export(self.source)
        a, b, c, d = data["lineups"][:4]
        self.fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": [
            a, dict(b, badge="house:slytherin"), dict(d, name="Gryffindor")]}))
        house = HouseCupSession(self.fixture)
        houses = command(house, "setup", mode="mine", linkedIds=["house:gryffindor"])
        command(house, "start", cupId=houses["cupId"])
        before = export(house)
        self.fixture.select_json(json.dumps([b["id"], d["id"]]))
        options = command(self.target, "preview", snapshot=data)["preview"]["linkOptions"]
        self.assertEqual([options[slot["id"]] for slot in (a, b, c)], ["link", "replace", "save"])
        links = {slot["id"]: options[slot["id"]] for slot in (a, b, c)}
        self.fixture.locked = True
        with self.assertRaises(ValueError):
            command(self.target, "restore", snapshot=data, links=links)
        self.assertNotIn(c["id"], self.fixture.rosters)
        self.fixture.locked = False
        restored = command(self.target, "restore", snapshot=data, links=links)
        self.assertEqual(restored["lockedIds"], sorted(links))
        self.assertIsNone(self.fixture.badges[b["id"]])
        self.assertEqual(export(self.target), data)
        args = dict(snapshot=data, cupId=restored["cupId"])
        with self.assertRaises(ValueError):
            command(self.target, "restore", **args)
        private = command(self.target, "restore", **args, confirmed=True)
        self.assertFalse(private["lockedIds"])
        self.assertFalse(private["selectedIds"])
        with self.assertRaises(ValueError):
            command(self.target, "restore", **args, confirmed=True)
        command(self.source, "finish-cup", cupId=self.source.cup_id, fixtureNumber=1, confirmed=True)
        final = command(self.target, "restore", snapshot=export(self.source), confirmed=True,
                        cupId=private["cupId"], links={d["id"]: "save"})
        self.assertFalse(final["lockedIds"])
        self.assertIn(d["id"], self.fixture.rosters)
        self.assertEqual(self.fixture.cup_locks, {"house:gryffindor"})
        self.assertEqual(export(house), before)

    def test_inconsistent_files_do_not_change_the_active_tournament_or_collection(self):
        command(self.source, "start", size=16, rules="canon")
        command(self.source, "finish-cup", cupId=self.source.cup_id, fixtureNumber=1, confirmed=True)
        data = export(self.source)
        self.assertEqual(data["results"][0]["events"][-1]["type"], "time_limit")
        key = command(self.target, "start", size=32, rules="fifa")["cupId"]
        before = export(self.target)
        collection = self.fixture.setup_json()
        state = random.getstate()
        cases = [
            ("type", "teams"), ("version", True), ("format", "house-cup"), ("rules", "fifa"),
            ("size", 32), ("mode", "invalid"), ("lineups.0", data["lineups"][1]),
            ("lineups.0.id", "house:ravenclaw"), ("lineups.0.name", "Club"), ("lineups.0.source", "linked"),
            ("lineups.0.players.0.skill", 0), ("lineups.0.badge", "data:image/png;base64,iVBORw0KGgoAAA=="),
            ("stage", "groups"), ("currentRound", 1), ("rounds.0.fixtures.0.fixtureNumber", True),
            ("rounds.0.standings.0.points", -1), ("rounds.1.qualifiers", []),
            ("rounds.4.fixtures.0.team1", "Other"), ("rounds.4.fixtures.0.winner", "Other"),
            ("rounds.5.fixtures.0.score", [0, 0]), ("champion", None), ("nextFixture", {}),
            ("results", data["results"][1:]), ("results", data["results"] + [data["results"][0]]),
            ("results.0.events.-1.minute", 239), ("results.0.events.-1.team", data["results"][0]["team1"]),
            ("results.0.team1_stats.goals", -1), ("results.24.events.-1.type", "time_limit"),
            ("results.26.events.-1.points", 0), ("results.26.team2_score", -1),
        ]
        for path, value in cases:
            with self.subTest(path=path):
                broken = copy.deepcopy(data)
                parent = broken
                *parts, last = path.split(".")
                for part in parts:
                    parent = parent[int(part)] if isinstance(parent, list) else parent[part]
                parent[int(last) if isinstance(parent, list) else last] = value
                with self.assertRaises(ValueError):
                    command(self.target, "restore", snapshot=broken, confirmed=True, cupId=key,
                            links={data["lineups"][2]["id"]: "save"})
        self.assertEqual(export(self.target), before)
        self.assertEqual(self.fixture.setup_json(), collection)
        self.assertEqual(random.getstate(), state)
