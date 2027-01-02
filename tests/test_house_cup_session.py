import json
import random
import unittest
from itertools import combinations

from engine.catalogue import HOUSE_NAMES
from web.python.bridge import MatchSetup, random_roster
from web.python.house_cup import HouseCupSession


IDS = ["house:" + name.lower() for name in HOUSE_NAMES]


class HouseCupSessionTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        self.fixture = MatchSetup()
        state = random.getstate()
        self.session = HouseCupSession(self.fixture)
        self.assertEqual(random.getstate(), state)

    def command(self, action, **fields):
        return json.loads(self.session.command_json(json.dumps(dict(action=action, **fields))))

    def start_temporary(self):
        draft = self.command("setup", mode="temporary")
        return self.command("start", cupId=draft["cupId"])

    def save_houses(self, count=4):
        teams = [dict(random_roster(name).to_dict(), badge="country:DNK") for name in HOUSE_NAMES[:count]]
        for team in teams:
            team["players"][0]["name"] = "Captain"
        self.fixture.import_teams_json(json.dumps({"teams": teams, "collectionOnly": True}))
        return teams

    def test_no_saved_houses_can_start_private_then_save_one(self):
        draft = self.command("setup", mode="mine")
        self.assertEqual([slot["source"] for slot in draft["lineups"]], ["private"] * 4)
        self.assertFalse(self.fixture.rosters)
        slot = draft["lineups"][0]
        slot["players"][0].update(name="First", skill=10)
        change = self.command("edit", cupId=draft["cupId"], id=slot["id"], players=slot["players"],
                              save=True, badge="country:KOR")
        self.assertIsNone(change["teams"])
        self.assertEqual(change["entry"]["badge"], "country:KOR")
        self.assertEqual(change["lineups"][0]["source"], "linked")
        self.assertEqual(list(self.fixture.rosters), [slot["id"]])
        self.command("discard", cupId=draft["cupId"])
        self.assertEqual(self.fixture.rosters[slot["id"]].players[0].name, "First")
        self.assertFalse(self.fixture.cup_links)

    def test_partial_reuse_syncs_edits_in_both_directions_and_confirms_replacement(self):
        teams = self.save_houses(2)
        self.fixture.select_json(json.dumps(IDS[:2]))
        draft = self.command("setup", mode="mine", linkedIds=IDS[:1])
        cup_id = draft["cupId"]
        first, second = draft["lineups"][:2]
        self.assertEqual(first["players"], teams[0]["players"])
        self.assertEqual(first["badge"], "country:DNK")
        self.assertEqual(second["players"][0]["name"], "Chaser 1")
        self.assertIsNone(second["badge"])
        first["players"][0]["name"] = "Cup edit"
        changed = self.command("edit", cupId=cup_id, id=IDS[0], players=first["players"], badge=IDS[3])
        self.assertEqual(changed["teams"][0]["players"], first["players"])
        self.assertIs(self.fixture.teams[0], self.fixture.rosters[IDS[0]])
        first["players"][0]["name"] = "Exhibition edit"
        self.fixture.save_lineup_json(json.dumps(dict(id=IDS[0], players=first["players"], badge=IDS[2])))
        current = self.command("status")["lineups"][0]
        self.assertEqual(current["players"], first["players"])
        self.assertEqual(current["badge"], IDS[2])
        self.save_houses(1)
        self.assertEqual(self.command("status")["lineups"][0]["players"][0]["name"], "Captain")

        payload = dict(cupId=cup_id, id=IDS[1], players=second["players"], save=True)
        before = self.fixture.setup_json()
        for invalid in (None, IDS[0]):
            with self.assertRaises(ValueError):
                self.command("edit", **payload, replaceId=invalid)
            self.assertEqual(self.fixture.setup_json(), before)
            self.assertEqual(self.command("status")["lineups"][1], second)
        saved = self.command("edit", **payload, replaceId=IDS[1])
        self.assertEqual(saved["lineups"][1]["source"], "linked")
        self.assertIsNone(saved["lineups"][1]["badge"])
        self.assertEqual(saved["teams"][1]["players"], second["players"])
        self.assertEqual(self.command("start", cupId=cup_id)["lockedIds"], sorted(IDS[:2]))

    def test_invalid_badge_during_rename_keeps_the_shared_team_and_draft_link(self):
        self.save_houses(1)
        self.fixture.select_json(json.dumps(IDS[:2]))
        draft = self.command("setup", mode="mine", linkedIds=IDS[:1])
        before = self.fixture.setup_json()
        state = random.getstate()
        players = self.fixture.teams[0].to_dict()["players"]
        players[0]["name"] = "New captain"
        edit = dict(id=IDS[0], name="Owls", players=players, badge="country:BAD", save=True)
        with self.assertRaisesRegex(ValueError, "Choose a bundled badge"):
            self.fixture.save_lineup_json(json.dumps(edit))
        self.assertEqual(self.fixture.setup_json(), before)
        self.assertEqual(self.command("status"), draft)
        self.assertIs(self.fixture.teams[0], self.fixture.rosters[IDS[0]])
        self.assertEqual(self.fixture.cup_links, {IDS[0]})
        self.assertEqual(random.getstate(), state)
        self.assertEqual(self.command("start", cupId=draft["cupId"])["lockedIds"], IDS[:1])

    def test_temporary_teams_never_touch_matching_saved_or_exhibition_teams(self):
        teams = self.save_houses(1)
        self.fixture.select_json(json.dumps(IDS[:2]))
        self.fixture.teams[1].players[0].name = "Exhibition only"
        self.fixture.locked = True
        before = self.fixture.setup_json()
        draft = self.command("setup", mode="temporary")
        self.assertTrue(all(slot["players"][0]["name"] == "Chaser 1" for slot in draft["lineups"]))
        cup_id = draft["cupId"]
        players = draft["lineups"][0]["players"]
        players[0]["name"] = "Private"
        payload = dict(cupId=cup_id, id=IDS[0], players=players, badge=IDS[2])
        changed = self.command("edit", **payload)
        with self.assertRaises(ValueError):
            self.command("edit", **payload, save=True, replaceId=IDS[0])
        with self.assertRaises(ValueError):
            self.command("choose", cupId=cup_id, id=IDS[0], source="linked")
        self.assertEqual(self.fixture.setup_json(), before)
        self.assertFalse(self.command("start", cupId=cup_id)["lockedIds"])
        self.fixture.locked = False
        self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))
        self.fixture.import_teams_json(json.dumps(dict(collectionOnly=True, teams=teams)))
        self.assertEqual(self.command("lineups", cupId=cup_id), changed)
        self.assertEqual(self.session.cup.teams[HOUSE_NAMES[0]].players[0].name, "Private")
        with self.assertRaises(ValueError):
            self.command("edit", **payload)
        self.command("discard", cupId=cup_id, confirmed=True)
        self.assertEqual(self.command("setup", mode="temporary")["lineups"][0]["players"][0]["name"], "Chaser 1")

    def test_deleted_or_renamed_links_require_a_new_choice_even_after_reimport(self):
        teams = self.save_houses(2)
        cup_id = self.command("setup", mode="mine", linkedIds=IDS[:2])["cupId"]
        self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))
        self.fixture.save_lineup_json(json.dumps(dict(id=IDS[1], name="New club", players=teams[1]["players"])))
        self.save_houses(2)
        for slot in self.command("status")["lineups"][:2]:
            self.assertEqual(slot["source"], "missing")
            self.assertIsNone(slot["players"])
        with self.assertRaises(ValueError):
            self.command("start", cupId=cup_id)
        self.command("choose", cupId=cup_id, id=IDS[0], source="private")
        self.command("choose", cupId=cup_id, id=IDS[1], source="linked")
        self.assertEqual(self.command("start", cupId=cup_id)["lockedIds"], [IDS[1]])

    def test_full_reuse_locks_every_write_until_final_and_preserves_original_lineups(self):
        teams = self.save_houses()
        state = random.getstate()
        draft = self.command("setup", mode="mine", linkedIds=IDS[::-1])
        cup_id = draft["cupId"]
        self.assertEqual([slot["id"] for slot in draft["lineups"]], IDS)
        self.command("start", cupId=cup_id)
        self.assertEqual(random.getstate(), state)
        self.fixture.select_json(json.dumps(IDS[:2]))
        self.fixture.locked = True
        self.fixture.locked = False
        club = dict(teams[0], name="Other club")
        for i, key in enumerate(IDS):
            with self.assertRaises(ValueError):
                self.fixture.draft_json(key)
            with self.assertRaises(ValueError):
                self.fixture.remove_team_json(json.dumps(dict(id=key)))
            for fields in (dict(id=key), dict(id=key, name="New club"), dict(id=None, replaceId=key)):
                with self.assertRaises(ValueError):
                    self.fixture.save_lineup_json(json.dumps(dict(teams[i], save=True, **fields)))
            with self.assertRaises(ValueError):
                self.fixture.import_teams_json(json.dumps(dict(collectionOnly=True, teams=[club, teams[i]])))
            self.assertFalse(any(e.name == club["name"] for e in self.fixture.catalogue.values()))
        self.fixture.import_teams_json(json.dumps(dict(collectionOnly=True, teams=[club])))
        self.assertEqual(len(self.fixture.rosters), 5)
        for number in range(1, 7):
            self.assertEqual(self.command("status")["lockedIds"], sorted(IDS))
            self.command("simulate-next", cupId=cup_id, fixtureNumber=number)
        self.assertEqual(self.command("status")["lockedIds"], [])
        self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))
        self.assertEqual(self.command("lineups", cupId=cup_id), draft)
        with self.assertRaises(ValueError):
            self.command("choose", cupId=cup_id, id=IDS[0], source="private")

    def test_exhibition_lock_survives_abandonment_and_blocks_linked_changes(self):
        teams = self.save_houses(1)
        self.fixture.select_json(json.dumps(IDS[:2]))
        self.fixture.locked = True
        with self.assertRaises(ValueError):
            self.command("setup", mode="mine", linkedIds=IDS[:1])
        self.fixture.locked = False
        draft = self.command("setup", mode="mine", linkedIds=IDS[:1])
        cup_id = draft["cupId"]
        self.fixture.locked = True
        with self.assertRaises(ValueError):
            self.command("edit", cupId=cup_id, id=IDS[0], players=teams[0]["players"])
        with self.assertRaises(ValueError):
            self.command("start", cupId=cup_id)
        self.fixture.locked = False
        self.command("start", cupId=cup_id)
        with self.assertRaises(ValueError):
            self.command("discard", cupId=cup_id)
        self.assertEqual(self.command("status")["lockedIds"], IDS[:1])
        self.fixture.locked = True
        self.command("discard", cupId=cup_id, confirmed=True)
        with self.assertRaises(ValueError):
            self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))
        self.fixture.locked = False
        self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))

    def test_invalid_setup_and_edits_do_not_mutate_state(self):
        self.save_houses(1)
        state = random.getstate()
        for mode, links in (("bad", []), ("temporary", IDS[:1]), ("mine", [IDS[0]] * 2),
                            ("mine", IDS), ("mine", ["country:DNK"]), ("mine", None)):
            with self.assertRaises(ValueError):
                self.command("setup", mode=mode, linkedIds=links)
        self.assertEqual(random.getstate(), state)
        draft = self.command("setup", mode="mine")
        slot = draft["lineups"][0]
        for fields in (dict(players=[]), dict(badge="bad"), dict(id="country:DNK"), dict(cupId=0)):
            payload = dict(cupId=draft["cupId"], id=slot["id"], players=slot["players"])
            payload.update(fields)
            with self.assertRaises(ValueError):
                self.command("edit", **payload)
            self.assertEqual(self.command("status"), draft)

    def test_discard_checks_follow_the_current_cup_and_stage(self):
        self.save_houses(1)
        draft = self.command("setup", mode="mine", linkedIds=IDS[:1])
        old = draft["cupId"]
        self.assertEqual(self.command("discard", cupId=old), {"cupId": old, "lockedIds": []})
        self.assertFalse(self.fixture.cup_links)

        key = self.command("setup", mode="mine", linkedIds=IDS[:1])["cupId"]
        with self.assertRaisesRegex(ValueError, "Start the cup before playing"):
            self.command("simulate-next", cupId=key)
        live = self.command("start", cupId=key)
        state = random.getstate()
        with self.assertRaisesRegex(ValueError, "Lineups are fixed after kickoff"):
            self.command("edit", cupId=key)
        with self.assertRaisesRegex(ValueError, "Confirm before abandoning"):
            self.command("discard", cupId=key, confirmed=1)
        with self.assertRaisesRegex(ValueError, "different cup"):
            self.command("discard", cupId=old, confirmed=True)
        self.assertEqual(self.command("status"), live)
        self.assertEqual(self.fixture.cup_locks, {IDS[0]})
        self.assertEqual(random.getstate(), state)

    def test_completed_cup_requires_ending_replay_before_discard(self):
        key = self.start_temporary()["cupId"]
        final = dict(cupId=key, fixtureNumber=6)
        finished = self.command("finish-cup", cupId=key, fixtureNumber=1, confirmed=True)
        state = random.getstate()
        report = self.command("recording", **final)
        self.assertEqual(self.command("replay", **final), report)
        with self.assertRaisesRegex(ValueError, "different cup"):
            self.command("end-replay", cupId=key + 1, fixtureNumber=6)
        with self.assertRaisesRegex(ValueError, "Return to the cup"):
            self.command("discard", cupId=key, confirmed=True)
        self.assertEqual(self.command("status"), finished)
        self.assertEqual(self.command("end-replay", **final), {"cupId": key})
        self.assertEqual(self.command("discard", cupId=key), {"cupId": key, "lockedIds": []})
        with self.assertRaisesRegex(ValueError, "Set up a House Cup first"):
            self.command("status")
        self.assertEqual(random.getstate(), state)

    def test_schedule_and_recordings_through_full_time(self):
        cup = self.start_temporary()
        pairs = [frozenset((f["team1"], f["team2"])) for f in cup["schedule"]]
        self.assertCountEqual(pairs, map(frozenset, combinations(HOUSE_NAMES, 2)))
        self.assertEqual([row["name"] for row in cup["standings"]], list(HOUSE_NAMES))
        self.assertEqual(cup["previousRanks"], {})
        recordings = []
        for number in range(1, 7):
            self.assertEqual(cup["nextFixture"], cup["schedule"][number - 1])
            self.assertIsNone(cup["champion"])
            self.assertTrue(all(f["score"] is None for f in cup["schedule"][number - 1:]))
            request = dict(cupId=cup["cupId"], fixtureNumber=number)
            before = {row["name"]: rank for rank, row in enumerate(cup["standings"], 1)}
            cup = self.command("simulate-next", **request)
            self.assertEqual(cup["previousRanks"], before if number > 1 else {})
            self.assertNotIn("events", json.dumps(cup))
            self.assertEqual(sum(row["points"] for row in cup["standings"]), number)
            fixture = cup["schedule"][number - 1]
            report = self.command("recording", **request)["recording"]
            self.assertEqual([report["team1"], report["team2"]], [fixture["team1"], fixture["team2"]])
            self.assertEqual(report["events"][-1]["score"], fixture["score"])
            recordings.append(report)

        self.assertIsNone(cup["nextFixture"])
        self.assertEqual(cup["champion"], cup["standings"][0]["name"])
        state = random.getstate()
        for number, report in enumerate(recordings, 1):
            replay = self.command("recording", cupId=cup["cupId"], fixtureNumber=number)
            self.assertEqual(replay["recording"], report)
        with self.assertRaises(ValueError):
            self.command("simulate-next", cupId=cup["cupId"], fixtureNumber=7)
        self.assertEqual(self.command("status"), cup)
        self.assertEqual(random.getstate(), state)

        self.command("discard", cupId=cup["cupId"])
        new_cup = self.start_temporary()
        self.assertNotEqual(cup["cupId"], new_cup["cupId"])
        for action in ("simulate-next", "recording"):
            with self.assertRaises(ValueError):
                self.command(action, cupId=cup["cupId"], fixtureNumber=1)
        self.assertEqual(self.command("status"), new_cup)

    def test_invalid_commands_and_duplicate_advances_leave_cup_and_rng_untouched(self):
        with self.assertRaises(ValueError):
            self.command("status")
        cup_id = self.start_temporary()["cupId"]
        state = random.getstate()
        for fields in ({"cupId": True, "fixtureNumber": 1}, {"fixtureNumber": 1},
                       {"cupId": cup_id}, {"cupId": cup_id, "fixtureNumber": True}):
            with self.assertRaises(ValueError):
                self.command("simulate-next", **fields)
        self.assertEqual(random.getstate(), state)
        cup = self.command("simulate-next", cupId=cup_id, fixtureNumber=1)
        state = random.getstate()
        for action, numbers in (("simulate-next", [1, 3, 0, "2", 2.0, None]),
                                ("recording", [0, -1, 2, "1", True, None]),
                                ("start", [1]), ("unknown", [1])):
            for number in numbers:
                with self.subTest(action=action, number=number), self.assertRaises(ValueError):
                    self.command(action, cupId=cup_id, fixtureNumber=number)
        self.assertEqual(self.command("status"), cup)
        self.assertEqual(random.getstate(), state)

    def test_watching_holds_scores_and_locks_until_full_time(self):
        self.save_houses(1)
        cup_id = self.command("setup", mode="mine", linkedIds=IDS[:1])["cupId"]
        before = self.command("start", cupId=cup_id)
        for number in range(1, 7):
            request = dict(cupId=cup_id, fixtureNumber=number)
            if number in (2, 4):
                before = self.command("simulate-next", **request)
                continue
            with self.assertRaises(ValueError):
                self.command("finish-watched", **request)
            watched = self.command("watch-next", **request)
            state = random.getstate()
            self.assertEqual(self.command("status"), before)
            self.assertIsNone(self.session.cup.champion)
            self.assertEqual(len(self.session.cup.rounds[0].results), number - 1)
            with self.assertRaises(ValueError):
                self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))
            for action in ("watch-next", "simulate-next", "finish-cup", "recording", "discard"):
                with self.subTest(action=action, number=number), self.assertRaises(ValueError):
                    self.command(action, **request, confirmed=True)
            for invalid in (dict(cupId=cup_id, fixtureNumber=number + 1),
                            dict(cupId=cup_id + 1, fixtureNumber=number)):
                with self.assertRaises(ValueError):
                    self.command("finish-watched", **invalid)
            self.assertEqual(self.command("status"), before)
            after = self.command("finish-watched", **request)
            self.assertEqual(self.command("recording", **request), watched)
            self.assertEqual(after["schedule"][number - 1]["score"], watched["recording"]["events"][-1]["score"])
            self.assertEqual(after["lockedIds"], IDS[:1] if number < 6 else [])
            with self.assertRaises(ValueError):
                self.command("finish-watched", **request)
            self.assertEqual(self.command("status"), after)
            self.assertEqual(random.getstate(), state)
            before = after
        self.assertEqual(after["champion"], after["standings"][0]["name"])
        self.fixture.remove_team_json(json.dumps(dict(id=IDS[0])))

    def test_finish_cup_only_simulates_unplayed_matches_and_preserves_recordings(self):
        self.save_houses(1)
        cup_id = self.command("setup", mode="mine", linkedIds=IDS[:1])["cupId"]
        self.command("start", cupId=cup_id)
        first = dict(cupId=cup_id, fixtureNumber=1)
        before = self.command("simulate-next", **first)
        report = self.command("recording", **first)
        state = random.getstate()
        for number, confirmed in [(1, True), (3, True), (2, False), (2, 1)]:
            with self.assertRaises(ValueError):
                self.command("finish-cup", cupId=cup_id, fixtureNumber=number, confirmed=confirmed)
        self.assertEqual(self.command("status"), before)
        self.assertEqual(random.getstate(), state)

        finished = self.command("finish-cup", cupId=cup_id, fixtureNumber=2, confirmed=True)
        self.assertIsNone(finished["nextFixture"])
        self.assertEqual(finished["champion"], finished["standings"][0]["name"])
        self.assertEqual(finished["lockedIds"], [])
        self.assertFalse(self.fixture.cup_locks)
        self.assertNotIn("events", json.dumps(finished))
        final_state = random.getstate()
        self.assertEqual(self.command("recording", **first), report)
        for game in finished["schedule"]:
            replay = self.command("recording", cupId=cup_id, fixtureNumber=game["fixtureNumber"])
            self.assertEqual(replay["recording"]["events"][-1]["score"], game["score"])
        with self.assertRaises(ValueError):
            self.command("finish-cup", cupId=cup_id, fixtureNumber=2, confirmed=True)
        self.assertEqual(self.command("status"), finished)
        self.assertEqual(random.getstate(), final_state)
