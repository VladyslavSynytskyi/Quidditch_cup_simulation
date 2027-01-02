import json
import random
import unittest
from collections import Counter

from engine.tournaments import Tournament, get_team_allocation, knockout_winner, ranked_names
from web.python.bridge import MatchSetup
from web.python.house_cup import HouseCupSession
from web.python.world_cup import WorldCupSession


class WorldCupSessionTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(random.setstate, random.getstate())
        self.fixture = MatchSetup()
        self.session = WorldCupSession(self.fixture)

    def send(self, action, **fields):
        return json.loads(self.session.command_json(json.dumps(dict(action=action, **fields))))

    def test_ranks_before_last_fixture_in_each_group(self):
        for rules in ("canon", "fifa"):
            with self.subTest(rules=rules):
                cup = self.send("start", size=16, rules=rules)
                key = cup["cupId"]
                self.assertEqual(cup["previousRanks"], {})
                expected = {}
                for number in range(1, 13):
                    group = cup["rounds"][cup["currentRound"] - 1]
                    if group["fixtures"][0]["score"]:
                        expected.update({row["name"]: i for i, row in enumerate(group["standings"], 1)})
                    cup = self.send("simulate-next", cupId=key, fixtureNumber=number)
                    self.assertEqual(cup["previousRanks"], expected)
                self.send("discard", cupId=key, confirmed=True)

    def test_all_formats_match_native_play_and_keep_recordings_separate(self):
        exhibition = self.fixture.setup_json()
        for size in (16, 32, 64):
            for rules in ("fifa", "canon"):
                with self.subTest(size=size, rules=rules):
                    random.seed(123)
                    native = Tournament.world_cup(size, fifa_style=rules == "fifa")
                    native.simulate_remaining()
                    expected_state = random.getstate()

                    random.seed(123)
                    cup = self.send("start", size=size, rules=rules)
                    cup_id = cup["cupId"]
                    self.assertEqual(cup["nextFixture"]["fixtureNumber"], 1)
                    self.assertEqual(cup["groupTimeLimit"], 240 if rules == "canon" else None)
                    lineups = self.send("lineups", cupId=cup_id)["lineups"]
                    self.assertEqual([self.fixture.catalogue[row["id"]].name for row in lineups],
                                     list(native.teams))
                    self.assertEqual([row["players"] for row in lineups],
                                     [team.to_dict()["players"] for team in native.teams.values()])
                    for action, played in (("simulate-next", 1), ("simulate-round", 6),
                                           ("simulate-groups", 6 * (size // 4))):
                        cup = self.send(action, cupId=cup_id, fixtureNumber=cup["played"] + 1)
                        self.assertEqual(cup["played"], played)
                        self.assertEqual(cup["nextFixture"]["fixtureNumber"], played + 1)
                        self.assertEqual(cup["currentRound"], played // 6 + 1)
                        self.assertEqual(bool(cup["rounds"][0]["qualifiers"]), played >= 6)
                    self.assertEqual(cup["stage"], "knockout")
                    self.assertIsNone(cup["rounds"][-1]["fixtures"][0]["score"])
                    cup = self.send("simulate-round", cupId=cup_id, fixtureNumber=cup["played"] + 1)
                    self.assertEqual(cup["currentRound"], size // 4 + 2)
                    cup = self.send("finish-cup", cupId=cup_id, fixtureNumber=cup["played"] + 1,
                                    confirmed=True)
                    self.assertEqual(cup["champion"], native.champion)
                    self.assertEqual(cup["stage"], "complete")
                    self.assertIsNone(cup["currentRound"])
                    self.assertIsNone(cup["nextFixture"])
                    self.assertEqual(cup["played"], cup["totalFixtures"])
                    self.assertNotIn('"events"', json.dumps(cup))
                    self.assertNotIn('"players"', json.dumps(cup))
                    self.assertEqual(len(cup["rounds"]), len(native.rounds))
                    for actual, expected in zip(cup["rounds"], native.rounds):
                        self.assertEqual(actual["title"], expected.title)
                        if expected.standings:
                            ranking = ranked_names(expected.standings)
                            self.assertEqual(actual["qualifiers"], ranking[:2 if rules == "fifa" else 1])
                            self.assertEqual(actual["standings"], [
                                dict(name=name, **expected.standings[name]) for name in ranking
                            ])
                        self.assertEqual(len(actual["fixtures"]), len(expected.results))
                        for game, result in zip(actual["fixtures"], expected.results):
                            self.assertEqual((game["team1"], game["team2"]), (result.team1, result.team2))
                            self.assertEqual(game["score"], [result.team1_score, result.team2_score])
                            if expected.standings is None:
                                self.assertEqual(game["winner"], knockout_winner(result))
                        last = actual["fixtures"][-1]["fixtureNumber"]
                        report = self.send("recording", cupId=cup_id, fixtureNumber=last)
                        self.assertEqual(report["recording"], json.loads(json.dumps(expected.results[-1].to_dict())))
                    self.assertEqual(random.getstate(), expected_state)
                    self.send("discard", cupId=cup_id)
        self.assertEqual(self.fixture.setup_json(), exhibition)
        self.assertFalse(self.fixture.rosters)

    def draft(self, mode="mine", **fields):
        return self.send("setup", size=16, rules="canon", mode=mode, **fields)

    def save(self, *teams):
        self.fixture.import_teams_json(json.dumps({"teams": teams, "collectionOnly": True}))

    def test_temporary_draw_uses_fresh_houses_and_excludes_custom_clubs(self):
        draft = self.draft("temporary")
        first = draft["lineups"][0]
        self.save(dict(first, name="Gryffindor", badge="house:slytherin"), dict(first, name="Owls"))
        groups = draft["groups"]
        groups[0][0] = "custom:1"
        for links in ([], ["custom:1"]):
            with self.assertRaises(ValueError):
                self.send("update-draw", cupId=draft["cupId"], groups=groups, linkedIds=links)
        groups[0][0] = "house:gryffindor"
        with self.assertRaises(ValueError):
            self.send("update-draw", cupId=draft["cupId"], groups=groups, linkedIds=[groups[0][0]])
        updated = self.send("update-draw", cupId=draft["cupId"], groups=groups)
        house = updated["lineups"][0]
        self.assertEqual(house["source"], "private")
        self.assertIsNone(house["badge"])
        self.send("start", cupId=updated["cupId"])
        self.assertFalse(self.fixture.cup_locks)
        data = self.send("export", cupId=updated["cupId"])["snapshot"]
        self.assertEqual(self.send("preview", snapshot=data)["preview"]["lineups"][0], house)

    def test_club_rename_and_removal_follow_the_draw_without_reusing_a_link(self):
        draft = self.draft()
        self.save(dict(draft["lineups"][0], name="Owls", badge="house:ravenclaw"))
        groups = draft["groups"]
        groups[1][2] = "custom:1"
        with self.assertRaises(ValueError):
            self.send("update-draw", cupId=draft["cupId"], groups=groups)
        updated = self.send("update-draw", cupId=draft["cupId"], groups=groups, linkedIds=["custom:1"])
        key = updated["cupId"]
        club = updated["lineups"][6]
        self.assertEqual(club["badge"], "house:ravenclaw")
        with self.assertRaises(ValueError):
            self.send("choose", cupId=key, id=club["id"], source="private")
        self.fixture.save_lineup(dict(club, name="Snowy Owls"))
        self.assertEqual(self.send("status")["lineups"][6]["name"], "Snowy Owls")
        self.fixture.remove_team_json(json.dumps({"id": club["id"]}))
        self.assertIsNone(self.send("status")["groups"][1][2])
        with self.assertRaises(ValueError):
            self.send("start", cupId=key)
        self.assertEqual(len(self.send("fill-empty", cupId=key)["lineups"]), 16)
        self.assertFalse(self.fixture.cup_links)

    def test_one_house_can_share_a_lineup_and_hold_two_independent_locks(self):
        draft = self.draft()
        self.save(dict(draft["lineups"][0], name="Gryffindor"))
        house = HouseCupSession(self.fixture)
        def houses(action, **fields):
            return json.loads(house.command_json(json.dumps(dict(action=action, **fields))))

        key = "house:gryffindor"
        house_id = houses("setup", mode="mine", linkedIds=[key])["cupId"]
        groups = draft["groups"]
        groups[0][0] = key
        private = self.send("update-draw", cupId=draft["cupId"], groups=groups)
        self.assertEqual(private["lineups"][0]["source"], "private")
        world_id = private["cupId"]
        shared = self.send("choose", cupId=world_id, id=key, source="linked")
        players = shared["lineups"][0]["players"]
        players[0]["name"] = "Shared captain"
        self.send("edit", cupId=world_id, id=key, players=players, badge="house:slytherin")
        self.assertEqual(next(s for s in houses("status")["lineups"] if s["id"] == key),
                         self.send("status")["lineups"][0])
        self.send("start", cupId=world_id)
        with self.assertRaises(ValueError):
            houses("edit", cupId=house_id, id=key, players=players)
        self.assertEqual(houses("start", cupId=house_id)["lockedIds"], [key])
        houses("finish-cup", cupId=house_id, fixtureNumber=1, confirmed=True)
        self.assertEqual(self.fixture.cup_locks, {key})
        with self.assertRaises(ValueError):
            self.fixture.remove_team_json(json.dumps({"id": key}))
        self.send("discard", cupId=world_id, confirmed=True)
        self.assertFalse(self.fixture.cup_locks)

    def test_swapping_positions_keeps_private_edits_and_saved_links(self):
        draft = self.draft()
        key = draft["cupId"]
        private, linked = draft["lineups"][0], draft["lineups"][9]
        self.save(linked)
        self.send("choose", cupId=key, id=linked["id"], source="linked")
        private["players"][0]["name"] = "Captain"
        edited = self.send("edit", cupId=key, id=private["id"], players=private["players"],
                           badge="house:ravenclaw")
        groups = draft["groups"]
        groups[0][0], groups[2][1] = groups[2][1], groups[0][0]
        state = random.getstate()
        swapped = self.send("update-draw", cupId=key, groups=groups)
        self.assertNotEqual(swapped["cupId"], key)
        self.assertEqual(swapped["groups"], groups)
        expected = edited["lineups"]
        expected[0], expected[9] = expected[9], expected[0]
        self.assertEqual(swapped["lineups"], expected)
        with self.assertRaises(ValueError):
            self.send("start", cupId=key)
        key = swapped["cupId"]
        cup = self.send("start", cupId=key)
        self.assertEqual(cup["lockedIds"], [linked["id"]])
        self.assertEqual([row["name"] for group in cup["rounds"] for row in group["standings"]],
                         [slot["name"] for slot in expected])
        self.assertEqual(self.send("lineups", cupId=key)["lineups"], expected)
        with self.assertRaises(ValueError):
            self.send("update-draw", cupId=key, groups=edited["groups"], fixtureNumber=1)
        self.assertEqual(self.send("status"), cup)
        self.assertEqual(random.getstate(), state)

    def test_empty_positions_never_shift_other_groups_or_delete_saved_teams(self):
        draft = self.draft()
        key = draft["cupId"]
        removed = draft["lineups"][4]
        self.save(removed)
        self.send("choose", cupId=key, id=removed["id"], source="linked")
        before = self.fixture.setup_json()
        groups = draft["groups"]
        groups[1] = [None] * 4
        partial = self.send("update-draw", cupId=key, groups=groups)
        self.assertEqual(partial["size"], 16)
        self.assertEqual(partial["groups"], groups)
        self.assertEqual(partial["lineups"], draft["lineups"][:4] + draft["lineups"][8:])
        self.assertFalse(self.fixture.cup_links)
        self.assertEqual(self.fixture.setup_json(), before)
        with self.assertRaises(ValueError):
            self.send("start", cupId=partial["cupId"])
        self.assertFalse(self.fixture.cup_locks)
        self.assertEqual(self.send("status"), partial)
        groups[1] = [slot["id"] for slot in draft["lineups"][4:8]]
        filled = self.send("update-draw", cupId=partial["cupId"], groups=groups)
        self.assertEqual(filled["lineups"][4]["source"], "private")
        self.assertEqual(filled["lineups"][8:], draft["lineups"][8:])
        self.assertEqual(self.send("start", cupId=filled["cupId"])["lockedIds"], [])

    def test_replacement_can_link_a_saved_country_without_rerolling_or_changing_exhibition(self):
        draft = self.draft()
        groups = draft["groups"]
        added = next(entry for entry in self.fixture.catalogue.values()
                     if entry.kind == "country" and entry.id not in self.session.lineups.names)
        first = draft["lineups"][0]
        self.save(first, dict(first, name=added.name, badge="house:ravenclaw"))
        self.send("choose", cupId=draft["cupId"], id=first["id"], source="linked")
        before = self.fixture.setup_json()
        state = random.getstate()
        groups[0][0] = added.id
        fields = dict(cupId=draft["cupId"], groups=groups)
        for links in (added.id, [None], [added.id, added.id], [first["id"]], [groups[1][0]]):
            with self.subTest(links=links), self.assertRaises(ValueError):
                self.send("update-draw", **fields, linkedIds=links)
        self.assertEqual(self.fixture.cup_links, {first["id"]})
        changed = self.send("update-draw", **fields, linkedIds=[added.id])
        self.assertEqual(changed["lineups"][0], dict(first, id=added.id, name=added.name,
                                                     source="linked", badge="house:ravenclaw"))
        self.assertEqual(changed["lineups"][1:], draft["lineups"][1:])
        self.assertEqual(self.fixture.cup_links, {added.id})
        self.assertEqual(self.fixture.setup_json(), before)
        self.assertEqual(self.send("start", cupId=changed["cupId"])["lockedIds"], [added.id])
        self.assertEqual(random.getstate(), state)

    def test_temporary_and_locked_replacements_cannot_link_a_saved_lineup(self):
        for mode in ("temporary", "mine"):
            draft = self.draft(mode=mode)
            groups = draft["groups"]
            added = next(entry for entry in self.fixture.catalogue.values()
                         if entry.kind == "country" and entry.id not in self.session.lineups.names)
            self.save(dict(draft["lineups"][0], name=added.name, badge="house:slytherin"))
            self.fixture.select_json(json.dumps([added.id, groups[0][0]]))
            self.fixture.locked = mode == "mine"
            before = self.send("status")
            groups[0][0] = added.id
            fields = dict(cupId=draft["cupId"], groups=groups)
            with self.assertRaises(ValueError):
                self.send("update-draw", **fields, linkedIds=[added.id])
            self.assertEqual(self.send("status"), before)
            private = self.send("update-draw", **fields)
            self.assertEqual(private["lineups"][0]["source"], "private")
            self.assertIsNone(private["lineups"][0]["badge"])
            self.assertFalse(self.fixture.cup_links)
            self.send("discard", cupId=private["cupId"])

    def test_clear_all_then_redraw_keeps_original_size_and_mode(self):
        for size in (16, 32, 64):
            with self.subTest(size=size):
                draft = self.send("setup", size=size, rules="fifa", mode="temporary")
                groups = [[None] * 4 for _ in draft["groups"]]
                empty = self.send("update-draw", cupId=draft["cupId"], groups=groups)
                self.assertEqual(empty["lineups"], [])
                self.assertEqual(empty["size"], size)
                with self.assertRaises(ValueError):
                    self.send("start", cupId=empty["cupId"])
                fresh = self.send("redraw", cupId=empty["cupId"], confirmed=True)
                self.assertEqual((fresh["size"], fresh["mode"], fresh["rules"]), (size, "temporary", "fifa"))
                self.assertEqual(len(fresh["lineups"]), size)
                key = fresh["cupId"]
                self.send("start", cupId=key)
                self.assertEqual(self.send("export", cupId=key)["snapshot"]["version"], 1)
                self.send("discard", cupId=key, confirmed=True)

    def test_fill_empty_keeps_manual_positions_and_draws_the_remaining_regions(self):
        for size in (16, 32, 64):
            with self.subTest(size=size):
                draft = self.send("setup", size=size, rules="canon", mode="temporary")
                groups = draft["groups"]
                for group in groups:
                    group[1] = group[3] = None
                partial = self.send("update-draw", cupId=draft["cupId"], groups=groups)
                filled = self.send("fill-empty", cupId=partial["cupId"])
                self.assertEqual(filled["lineups"][::2], draft["lineups"][::2])
                ids = [key for group in filled["groups"] for key in group]
                self.assertEqual(len(set(ids)), size)
                regions = Counter(self.fixture.catalogue[key].continent for key in ids)
                self.assertEqual(regions, get_team_allocation(size))
                state = random.getstate()
                self.assertEqual(self.send("fill-empty", cupId=filled["cupId"]), filled)
                self.assertEqual(random.getstate(), state)
                self.send("discard", cupId=filled["cupId"])

    def test_fill_accepts_custom_regions_and_leaves_existing_links_alone(self):
        draft = self.draft()
        # update-draw can only link a saved team when it enters the draw.
        drawn = {slot["id"] for slot in draft["lineups"]}
        european = [e.id for e in self.fixture.catalogue.values()
                    if e.continent == "Europe" and e.id not in drawn][:12]
        saved = self.fixture.catalogue[european[0]]
        self.save(dict(draft["lineups"][0], name=saved.name, badge="house:ravenclaw"))
        groups = [european[i:i + 3] + [None] for i in range(0, 12, 3)]
        partial = self.send("update-draw", cupId=draft["cupId"], groups=groups, linkedIds=[saved.id])
        filled = self.send("fill-empty", cupId=partial["cupId"])
        self.assertEqual(filled["lineups"][0], partial["lineups"][0])
        for old, new in zip(groups, filled["groups"]):
            self.assertEqual(old[:3], new[:3])
            self.assertNotEqual(self.fixture.catalogue[new[3]].continent, "Europe")
        self.assertEqual(self.send("start", cupId=filled["cupId"])["lockedIds"], [saved.id])

    def test_randomise_group_excludes_the_original_teams_and_preserves_other_vacancies(self):
        draft = self.draft()
        first, removed = draft["lineups"][0], draft["lineups"][4]
        self.save(first, removed)
        key = draft["cupId"]
        for team in (first, removed):
            self.send("choose", cupId=key, id=team["id"], source="linked")
        groups = draft["groups"]
        groups[2][1] = None
        partial = self.send("update-draw", cupId=key, groups=groups)
        saved = self.fixture.setup_json()
        result = self.send("randomise-group", cupId=partial["cupId"], group=2, confirmed=True)
        self.assertEqual(self.fixture.setup_json(), saved)
        self.assertEqual(self.fixture.cup_links, {first["id"]})
        self.assertEqual(result["lineups"][:4], partial["lineups"][:4])
        self.assertEqual(result["lineups"][8:], partial["lineups"][8:])
        self.assertIsNone(result["groups"][2][1])
        self.assertTrue(set(result["groups"][1]).isdisjoint(slot["id"] for slot in partial["lineups"]))
        self.assertEqual(len(set(result["groups"][1])), 4)
        self.assertTrue(all(slot["source"] == "private" for slot in result["lineups"][4:8]))

    def test_invalid_group_actions_are_atomic_and_kickoff_freezes_the_draw(self):
        draft = self.draft()
        key = draft["cupId"]
        state = random.getstate()
        for number in (None, 0, False, True, 1.0, "2", 5, -1):
            with self.subTest(number=number), self.assertRaises(ValueError):
                self.send("randomise-group", cupId=key, group=number, confirmed=True)
        with self.assertRaises(ValueError):
            self.send("randomise-group", cupId=key, group=1)
        self.assertEqual(self.send("status"), draft)
        self.assertEqual(random.getstate(), state)
        empty = self.send("update-draw", cupId=key, groups=[[None] * 4 for _ in range(4)])
        drawn = self.send("randomise-group", cupId=empty["cupId"], group=4)
        self.assertEqual(drawn["groups"][:3], empty["groups"][:3])
        with self.assertRaises(ValueError):
            self.send("fill-empty", cupId=empty["cupId"])
        full = self.send("fill-empty", cupId=drawn["cupId"])
        started = self.send("start", cupId=full["cupId"])
        for action in ("fill-empty", "randomise-group"):
            with self.assertRaises(ValueError):
                self.send(action, cupId=full["cupId"], fixtureNumber=1, group=1, confirmed=True)
        self.assertEqual(self.send("status"), started)

    def test_invalid_and_stale_draws_leave_lineups_links_and_randomness_untouched(self):
        draft = self.draft()
        first = draft["lineups"][0]
        self.save(first)
        key = draft["cupId"]
        self.send("choose", cupId=key, id=first["id"], source="linked")
        before = self.send("status")
        groups = draft["groups"]
        new_id = next(k for k in self.session.country_ids.values() if k not in self.session.lineups.names)
        state = random.getstate()
        self.assertEqual(self.send("update-draw", cupId=key, groups=groups), before)
        invalid = [None, {}, groups[:-1], groups + [groups[0]], [[], *groups[1:]], ["1234", *groups[1:]]]
        for bad in (False, [], {}, "unknown", groups[1][1], new_id):
            invalid.append([[new_id, None, None, bad], *groups[1:]])
        for proposal in invalid:
            with self.subTest(proposal=proposal), self.assertRaises(ValueError):
                self.send("update-draw", cupId=key, groups=proposal)
        with self.assertRaises(ValueError):
            self.send("update-draw", cupId=key - 1, groups=[[None] * 4, *groups[1:]])
        self.assertEqual(self.send("status"), before)
        self.assertEqual(self.fixture.cup_links, {first["id"]})
        self.assertEqual(random.getstate(), state)

    def test_start_requires_the_current_draw_id_once_setup_has_begun(self):
        options = dict(size=16, rules="canon")
        state = random.getstate()
        with self.assertRaisesRegex(ValueError, "Choose saved teams after the draw"):
            self.send("start", **options, linkedIds=["country:DNK"])
        with self.assertRaisesRegex(ValueError, "Set up a World Cup first"):
            self.send("start", **options, cupId=None)
        self.assertEqual(random.getstate(), state)

        draft = self.draft()
        old = draft["cupId"]
        groups = draft["groups"]
        groups[0], groups[1] = groups[1], groups[0]
        changed = self.send("update-draw", cupId=old, groups=groups)
        state = random.getstate()
        with self.assertRaisesRegex(ValueError, "Close the current World Cup first"):
            self.send("start", **options)
        for stale in (None, old, True):
            with self.subTest(stale=stale), self.assertRaisesRegex(ValueError, "different World Cup"):
                self.send("start", cupId=stale)
        self.assertEqual(self.send("status"), changed)
        key = changed["cupId"]
        self.send("start", cupId=key)
        saved = self.send("export", cupId=key)["snapshot"]
        self.assertEqual(saved["draw"], "custom")
        self.assertEqual(saved["lineups"], changed["lineups"])
        self.assertEqual(random.getstate(), state)

    def test_watched_group_final_opens_knockouts_only_at_full_time(self):
        key = self.send("start", size=16, rules="canon")["cupId"]
        for number in (1, 7, 13):
            self.send("simulate-round", cupId=key, fixtureNumber=number)
        for number in range(19, 24):
            self.send("simulate-next", cupId=key, fixtureNumber=number)
        before = self.send("status")
        final = dict(cupId=key, fixtureNumber=24)
        watched = self.send("watch-next", **final)
        state = random.getstate()
        self.assertEqual(self.send("status"), before)
        self.assertEqual(before["stage"], "groups")
        self.assertEqual(len(before["rounds"]), 4)
        after = self.send("finish-watched", **final)
        self.assertEqual(after["stage"], "knockout")
        self.assertEqual(after["nextFixture"]["fixtureNumber"], 25)
        with self.assertRaisesRegex(ValueError, "has not been played"):
            self.send("replay", cupId=key, fixtureNumber=25)
        self.assertEqual(self.send("replay", **final), watched)
        self.send("end-replay", **final)
        self.assertEqual(self.send("status"), after)
        self.assertEqual(random.getstate(), state)

    def test_watch_commits_only_the_pending_fixture_once(self):
        before = self.send("start", size=16, rules="canon")
        key = dict(cupId=before["cupId"], fixtureNumber=1)
        for action in ("finish-watched", "replay", "end-replay"):
            with self.assertRaises(ValueError):
                self.send(action, **key)
        recording = self.send("watch-next", **key)["recording"]
        state = random.getstate()
        for action in ("watch-next", "simulate-next", "simulate-round", "simulate-groups",
                       "finish-cup", "discard", "recording", "replay"):
            with self.assertRaises(ValueError):
                self.send(action, **key, confirmed=True)
        for number in (True, 2):
            with self.assertRaises(ValueError):
                self.send("finish-watched", cupId=key["cupId"], fixtureNumber=number)
        self.assertEqual(self.send("status"), before)
        after = self.send("finish-watched", **key, recording={"team1_score": -1})
        self.assertEqual(after["played"], 1)
        self.assertEqual(self.send("recording", **key)["recording"], recording)
        with self.assertRaises(ValueError):
            self.send("finish-watched", **key)
        self.assertEqual(self.send("status"), after)
        self.assertEqual(random.getstate(), state)

    def test_replays_across_rounds_preserve_progress_and_randomness(self):
        cup_id = self.send("start", size=16, rules="fifa")["cupId"]
        self.send("simulate-groups", cupId=cup_id, fixtureNumber=1)
        before = self.send("simulate-round", cupId=cup_id, fixtureNumber=25)
        state = random.getstate()
        for number in (1, 24, 25, 28):
            key = dict(cupId=cup_id, fixtureNumber=number)
            original = self.send("recording", **key)
            self.assertEqual(self.send("replay", **key), original)
            for action in ("watch-next", "simulate-next", "finish-cup", "discard", "end-replay"):
                with self.assertRaises(ValueError):
                    self.send(action, cupId=cup_id, fixtureNumber=29, confirmed=True)
            self.send("end-replay", **key)
            self.assertEqual(self.send("status"), before)
        self.assertEqual(random.getstate(), state)

    def test_draw_survives_edits_and_kickoff_without_rerolling(self):
        for size in (16, 32, 64):
            for rules in ("fifa", "canon"):
                with self.subTest(size=size, rules=rules):
                    random.seed(123)
                    native = Tournament.world_cup(size, fifa_style=rules == "fifa")
                    state = random.getstate()
                    random.seed(123)
                    draft = self.send("setup", size=size, rules=rules, mode="temporary")
                    cup_id = draft["cupId"]
                    self.assertEqual(draft["stage"], "draft")
                    slots = draft["lineups"]
                    self.assertEqual([slot["name"] for slot in slots], list(native.teams))
                    self.assertEqual([key for group in draft["groups"] for key in group],
                                     [slot["id"] for slot in slots])
                    self.assertTrue(all(len(group) == 4 for group in draft["groups"]))
                    self.assertTrue(all(slot["source"] == "private" for slot in slots))
                    for slot, team in zip(slots, native.teams.values()):
                        self.assertEqual([p["skill"] for p in slot["players"]], [p.skill for p in team.players])
                        self.assertEqual([p["name"] for p in slot["players"][-2:]], ["Keeper", "Seeker"])
                    first = slots[0]
                    first["players"][0].update(skill=9, name="Captain")
                    changed = self.send("edit", cupId=cup_id, id=first["id"], players=first["players"],
                                        badge="house:ravenclaw")
                    self.assertEqual(changed["groups"], draft["groups"])
                    cup = self.send("start", cupId=cup_id)
                    self.assertEqual(cup["rules"], rules)
                    self.assertEqual([list(group.standings) for group in native.rounds],
                                     [[row["name"] for row in group["standings"]] for group in cup["rounds"]])
                    self.assertEqual(self.session.cup.teams[first["name"]].players[0].name, "Captain")
                    self.assertEqual(self.send("lineups", cupId=cup_id)["lineups"], changed["lineups"])
                    self.assertEqual(random.getstate(), state)
                    self.send("discard", cupId=cup_id, confirmed=True)

    def test_linked_country_syncs_saves_and_locks_until_the_final(self):
        draft = self.draft()
        cup_id = draft["cupId"]
        first, second, third = draft["lineups"][:3]
        key = first["id"]
        self.fixture.select_json(json.dumps([key, second["id"]]))
        self.save(dict(first, badge="house:slytherin"))
        chosen = self.send("choose", cupId=cup_id, id=key, source="linked")
        self.assertEqual(chosen["lineups"][0]["badge"], "house:slytherin")
        first["players"][0]["name"] = "Cup edit"
        edit = self.send("edit", cupId=cup_id, id=key, players=first["players"], badge=third["id"])
        self.assertEqual(edit["teams"][0]["players"], first["players"])
        first["players"][0]["name"] = "Team edit"
        self.fixture.save_lineup(dict(id=key, players=first["players"], badge=second["id"]))
        current = self.send("status")["lineups"][0]
        self.assertEqual(current["players"], first["players"])
        self.assertEqual(current["badge"], second["id"])

        # Both a temporary exhibition side and a saved team require replacement consent.
        fields = dict(cupId=cup_id, id=second["id"], players=second["players"], save=True)
        for saved in (False, True):
            if saved:
                self.save(second)
            before = self.fixture.setup_json()
            with self.assertRaises(ValueError):
                self.send("edit", **fields, replaceId=key)
            self.assertEqual(self.fixture.setup_json(), before)
        self.send("edit", **fields, replaceId=second["id"])
        saved = self.send("edit", cupId=cup_id, id=third["id"], players=third["players"], save=True)
        self.assertIsNone(saved["teams"])
        self.assertEqual(saved["lineups"][2]["source"], "linked")
        self.fixture.locked = True
        with self.assertRaises(ValueError):
            self.send("start", cupId=cup_id)
        self.assertFalse(self.fixture.cup_locks)
        self.fixture.locked = False
        locked = sorted([key, second["id"], third["id"]])
        self.assertEqual(self.send("start", cupId=cup_id)["lockedIds"], locked)
        self.assertEqual(self.send("simulate-groups", cupId=cup_id, fixtureNumber=1)["lockedIds"], locked)
        with self.assertRaises(ValueError):
            self.fixture.remove_team_json(json.dumps({"id": key}))
        with self.assertRaises(ValueError):
            self.fixture.save_lineup(dict(id=key, name="Another team", players=first["players"]))
        with self.assertRaises(ValueError):
            self.save(draft["lineups"][3], first)
        self.assertEqual(sorted(self.fixture.rosters), locked)
        for action in ("choose", "edit", "redraw"):
            with self.assertRaises(ValueError):
                self.send(action, cupId=cup_id, id=key, source="private", players=first["players"], confirmed=True)
        semis = self.send("simulate-round", cupId=cup_id, fixtureNumber=25)
        game = dict(cupId=cup_id, fixtureNumber=27)
        report = self.send("watch-next", **game)
        self.assertEqual(self.send("status"), semis)
        self.assertEqual(semis["lockedIds"], locked)
        self.assertIsNone(semis["champion"])
        final = self.send("finish-watched", **game)
        self.assertEqual(final["champion"], final["rounds"][-1]["fixtures"][0]["winner"])
        self.assertFalse(final["lockedIds"])
        self.save(dict(first, badge=None))
        self.assertEqual(self.send("replay", **game), report)
        self.send("end-replay", **game)
        self.assertEqual(self.send("status"), final)
        self.assertEqual(self.send("lineups", cupId=cup_id)["lineups"], saved["lineups"])

    def test_deleted_link_stays_missing_and_redraw_invalidates_old_commands(self):
        draft = self.draft()
        slot = draft["lineups"][0]
        fields = dict(cupId=draft["cupId"], id=slot["id"])
        self.save(slot)
        self.send("choose", **fields, source="linked")
        self.fixture.remove_team_json(json.dumps({"id": slot["id"]}))
        self.save(slot)
        self.assertEqual(self.send("status")["lineups"][0]["source"], "missing")
        with self.assertRaises(ValueError):
            self.send("start", **fields)
        self.send("choose", **fields, source="linked")
        with self.assertRaises(ValueError):
            self.send("redraw", **fields)
        fresh = self.send("redraw", **fields, confirmed=True)
        self.assertNotEqual(fresh["cupId"], draft["cupId"])
        self.assertEqual((fresh["size"], fresh["rules"], fresh["mode"]), (16, "canon", "mine"))
        self.assertFalse(self.fixture.cup_links)
        with self.assertRaises(ValueError):
            self.send("start", **fields)
        self.assertEqual(self.send("status"), fresh)

    def test_temporary_draw_cannot_touch_saved_teams_or_exhibition(self):
        draft = self.draft(mode="temporary")
        first, second = draft["lineups"][:2]
        self.save(first)
        self.fixture.select_json(json.dumps([first["id"], second["id"]]))
        self.fixture.locked = True
        before = self.fixture.setup_json()
        fields = dict(cupId=draft["cupId"], id=first["id"])
        players = first["players"]
        players[0]["name"] = "Private edit"
        for action, extra in [("choose", dict(source="linked")), ("edit", dict(players=players, save=True)),
                              ("edit", dict(players=players, badge="bad")), ("edit", dict(players=[])),
                              ("choose", dict(source="private", id="house:gryffindor"))]:
            with self.assertRaises(ValueError):
                self.send(action, **{**fields, **extra})
        self.send("edit", **fields, players=players, badge=second["id"])
        self.assertEqual(self.send("start", **fields)["lockedIds"], [])
        self.send("discard", **fields, confirmed=True)
        self.assertEqual(self.fixture.setup_json(), before)
        self.assertTrue(self.fixture.locked)

    def test_house_and_world_cup_locks_are_independent(self):
        house = HouseCupSession(self.fixture)
        def houses(action, **fields):
            return json.loads(house.command_json(json.dumps(dict(action=action, **fields))))

        draft = self.draft()
        first = draft["lineups"][0]
        house_id = "house:gryffindor"
        self.save(first, dict(first, name="Gryffindor"))
        house_cup = houses("setup", mode="mine", linkedIds=[house_id])["cupId"]
        houses("start", cupId=house_cup)
        before = houses("export", cupId=house_cup)
        self.send("choose", cupId=draft["cupId"], id=first["id"], source="linked")
        self.send("discard", cupId=draft["cupId"])
        self.assertEqual(houses("export", cupId=house_cup), before)
        self.assertEqual(self.fixture.cup_locks, {house_id})
        draft = self.draft()
        slot = draft["lineups"][0]
        self.save(slot)
        self.send("choose", cupId=draft["cupId"], id=slot["id"], source="linked")
        self.assertEqual(self.send("start", cupId=draft["cupId"])["lockedIds"], [slot["id"]])
        self.assertEqual(houses("status")["lockedIds"], [house_id])
        houses("finish-cup", cupId=house_cup, fixtureNumber=1, confirmed=True)
        self.assertEqual(self.fixture.cup_locks, {slot["id"]})
        with self.assertRaises(ValueError):
            self.save(slot)
        self.send("discard", cupId=draft["cupId"], confirmed=True)
        self.assertFalse(self.fixture.cup_locks)
        self.save(slot)

    def test_invalid_or_stale_commands_cannot_advance_or_replace_a_cup(self):
        for size, rules in [(4, "fifa"), (16.0, "canon"), (16, "other")]:
            with self.assertRaises(ValueError):
                self.send("start", size=size, rules=rules)
        cup = self.send("start", size=16, rules="canon")
        state = random.getstate()
        for action, number in [("simulate-next", True), ("simulate-round", 2), ("recording", 1),
                               ("finish-cup", 1), ("discard", 1), ("unknown", 1)]:
            with self.assertRaises(ValueError):
                self.send(action, cupId=cup["cupId"], fixtureNumber=number)
        with self.assertRaises(ValueError):
            self.send("start", size=32, rules="fifa")
        self.assertEqual(self.send("status"), cup)
        self.assertEqual(random.getstate(), state)
        self.send("discard", cupId=cup["cupId"], confirmed=True)
        new = self.send("start", size=16, rules="canon")
        with self.assertRaises(ValueError):
            self.send("simulate-next", cupId=cup["cupId"], fixtureNumber=1)
        knockout = self.send("simulate-groups", cupId=new["cupId"], fixtureNumber=1)
        with self.assertRaises(ValueError):
            self.send("simulate-next", cupId=new["cupId"], fixtureNumber=1)
        with self.assertRaises(ValueError):
            self.send("simulate-groups", cupId=new["cupId"], fixtureNumber=25)
        self.assertEqual(self.send("status"), knockout)
