import json
import random
import unittest
from pathlib import Path

from engine.simulation import simulate_match_detailed
from web.python.bridge import MatchSetup, simulate_match_json


class BrowserBridgeTests(unittest.TestCase):
    def test_import_uses_cli_names_and_preserves_custom_rosters(self):
        fixture = MatchSetup()
        home, away = [team.to_dict() for team in fixture.teams]
        home["name"] = "  Aurora  "
        home["players"].reverse()
        home["players"][0]["name"] = "Zoë"
        away["name"] = "ravenclaw"
        extra = dict(away, name="Falcons")
        state = random.getstate()
        result = json.loads(fixture.import_teams_json(json.dumps({"teams": [home, away, extra]})))
        first, second, third = result["entries"]
        self.assertEqual([first["kind"], second["id"], third["kind"]], ["custom", "house:ravenclaw", "custom"])
        self.assertEqual([team.name for team in fixture.teams], ["Aurora", "Ravenclaw"])
        self.assertEqual(result["teams"][0]["players"], home["players"])
        swapped = json.loads(fixture.select_json(json.dumps([third["id"], first["id"]])))
        self.assertEqual(swapped[0]["name"], "Falcons")
        self.assertEqual(swapped[1], result["teams"][0])
        self.assertEqual(random.getstate(), state)

    def test_single_import_updates_one_side_and_keeps_its_id(self):
        fixture = MatchSetup()
        home, away = fixture.teams
        data = dict(home.to_dict(), name="Aurora")
        payload = {"teams": [data], "side": "away"}
        fixture.import_teams_json(json.dumps(payload))
        key = fixture.ids[1]
        self.assertIs(fixture.teams[0], home)
        data["players"][0]["skill"] = 9
        fixture.import_teams_json(json.dumps(payload))
        self.assertEqual(fixture.ids[1], key)
        self.assertEqual(fixture.teams[1].players[0].skill, 9)
        self.assertNotIn(away, fixture.rosters.values())

    def test_import_rejects_bad_files_without_partial_changes(self):
        fixture = MatchSetup()
        before = fixture.setup_json()
        cache = fixture.rosters.copy()
        home, away = [team.to_dict() for team in fixture.teams]
        custom = dict(away, name="Falcons")
        invalid = [None, {}, {"teams": []}, {"teams": [home], "side": "away"},
                   {"teams": [custom], "side": "other"}, {"teams": [custom, dict(custom, name=" FALCONS ")]},
                   {"teams": [home, dict(custom, name=" ")]}, {"teams": [home, dict(custom, players=[])]}]
        for change in ({"role": "Keeper"}, {"skill": False}, {"skill": 11}, {"name": None}):
            players = custom["players"]
            invalid.append({"teams": [home, dict(custom, players=players[:-1] + [dict(players[-1], **change)])]})
        for payload in invalid:
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                fixture.import_teams_json(json.dumps(payload))
            self.assertEqual(fixture.setup_json(), before)
            self.assertEqual(fixture.rosters, cache)

    def test_house_and_country_rosters_default_to_roles(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        teams = json.loads(fixture.select_json('["country:CAN", "house:gryffindor"]'))
        for team in teams:
            self.assertEqual([p["name"] for p in team["players"]],
                             ["Chaser 1", "Chaser 2", "Chaser 3", "Beater 1", "Beater 2", "Keeper", "Seeker"])

    def test_bundled_rosters_can_be_imported_like_any_other_file(self):
        source = Path(__file__).resolve().parents[1] / "DenSKo.json"
        rosters = json.loads(source.read_text(encoding="utf-8"))
        fixture = MatchSetup()
        fixture.import_teams_json(json.dumps({"teams": rosters}))
        self.assertEqual([team.to_dict() for team in fixture.teams], rosters)

    def test_incomplete_team_is_rejected_before_kickoff(self):
        fixture = MatchSetup()
        rosters = [team.to_dict() for team in fixture.teams]
        rosters[0]["players"].pop()
        with self.assertRaises(ValueError):
            fixture.import_teams_json(json.dumps({"teams": rosters}))

    def test_session_starts_with_two_temporary_countries_and_no_saved_teams(self):
        fixture = MatchSetup()
        state = random.getstate()
        setup = json.loads(fixture.setup_json())
        self.assertEqual(random.getstate(), state)
        self.assertEqual(len(set(fixture.ids)), 2)
        self.assertTrue(all(key.startswith("country:") for key in fixture.ids))
        self.assertEqual([team["catalogueId"] for team in setup["teams"]], fixture.ids)
        self.assertFalse(any("players" in entry for entry in setup["catalogue"]))
        self.assertFalse(fixture.rosters)

    def test_temporary_roster_lasts_only_while_selected(self):
        fixture = MatchSetup()
        ids = ["house:ravenclaw", "country:JPN"]
        fixture.select_json(json.dumps(ids))
        home, away = fixture.teams
        players = away.to_dict()["players"]
        players[0]["name"] = "Temporary"
        fixture.save_lineup_json(json.dumps({"id": ids[1], "players": players}))
        away = fixture.teams[1]
        simulate_match_json(fixture.teams)
        self.assertIs(fixture.teams[1], away)
        fixture.select_json('["country:KOR", "country:JPN"]')
        self.assertIs(fixture.teams[1], away)
        fixture.select_json('["country:KOR", "country:DNK"]')
        fixture.select_json(json.dumps(ids))
        self.assertIsNot(fixture.teams[0], home)
        self.assertIsNot(fixture.teams[1], away)
        self.assertEqual(fixture.teams[1].players[0].name, "Chaser 1")
        self.assertFalse(fixture.rosters)

    def test_override_by_name_and_shared_edits(self):
        fixture = MatchSetup()
        home, away = fixture.teams
        replacement = home.to_dict()
        replacement["name"] = " " + home.name.upper() + " "
        replacement["players"][0]["skill"] = 9
        result = json.loads(fixture.import_teams_json(json.dumps({"teams": [replacement], "collectionOnly": True})))
        key = fixture.ids[0]
        self.assertEqual(result["entries"][0]["id"], key)
        self.assertIs(fixture.teams[0], fixture.rosters[key])
        self.assertIs(fixture.teams[1], away)
        self.assertEqual(len(fixture.catalogue), 241)
        players = replacement["players"]
        players[0]["skill"] = 2
        fixture.save_lineup_json(json.dumps({"id": key, "players": players, "save": False}))
        self.assertIs(fixture.teams[0], fixture.rosters[key])
        self.assertEqual(fixture.rosters[key].players[0].skill, 2)

    def test_locked_participants_reject_writes_but_others_can_be_created(self):
        fixture = MatchSetup()
        team = fixture.teams[0].to_dict()
        fixture.locked = True
        key = fixture.ids[0]
        original = fixture.teams
        with self.assertRaises(ValueError):
            fixture.save_lineup_json(json.dumps({"id": key, "players": team["players"], "save": True}))
        with self.assertRaises(ValueError):
            fixture.select_json('["country:KOR", "country:DNK"]')
        other = dict(team, name="Owls")
        with self.assertRaises(ValueError):
            fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": [other, team]}))
        self.assertFalse(fixture.rosters)
        payload = dict(other, id=None, save=True)
        result = json.loads(fixture.save_lineup_json(json.dumps(payload)))
        self.assertIsNone(result["teams"])
        self.assertEqual(len(fixture.rosters), 1)
        self.assertIs(fixture.teams, original)
        with self.assertRaises(ValueError):
            fixture.save_lineup_json(json.dumps(dict(payload, name=" OWLS ")))

    def test_creation_requires_confirmation_for_the_matching_roster_only(self):
        fixture = MatchSetup()
        home, away = fixture.teams
        key = fixture.ids[0]
        draft = dict(home.to_dict(), name=" " + home.name.lower() + " ", id=None, save=True)
        draft["players"][0]["name"] = "New Chaser"
        before = fixture.setup_json()
        for invalid in (None, fixture.ids[1]):
            with self.assertRaises(ValueError):
                fixture.save_lineup_json(json.dumps(dict(draft, replaceId=invalid)))
            self.assertEqual(fixture.setup_json(), before)
        draft["replaceId"] = key
        fixture.locked = True
        with self.assertRaises(ValueError):
            fixture.save_lineup_json(json.dumps(draft))
        self.assertEqual(fixture.setup_json(), before)
        fixture.locked = False
        fixture.save_lineup_json(json.dumps(draft))
        self.assertIs(fixture.teams[0], fixture.rosters[key])
        self.assertIs(fixture.teams[1], away)
        self.assertEqual(fixture.teams[0].name, home.name)
        self.assertEqual(fixture.teams[0].players[0].name, "New Chaser")

    def test_only_confirmed_replacement_can_reorder_existing_positions(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        home, away = fixture.teams
        key = fixture.ids[0]
        players = home.to_dict()["players"][::-1]
        before = fixture.setup_json()
        state = random.getstate()
        for save in (False, True):
            with self.subTest(save=save), self.assertRaisesRegex(ValueError, "original slot"):
                fixture.save_lineup_json(json.dumps(dict(id=key, players=players, save=save)))
        self.assertEqual(fixture.setup_json(), before)
        self.assertFalse(fixture.badges)

        payload = dict(id=None, name=home.name, players=players, save=True, replaceId=key)
        result = json.loads(fixture.save_lineup_json(json.dumps(payload)))
        self.assertEqual(result["teams"][0]["players"], players)
        self.assertIs(fixture.teams[0], fixture.rosters[key])
        self.assertIs(fixture.teams[1], away)
        self.assertEqual(random.getstate(), state)

    def test_saved_team_edits_stay_shared_after_switching_away(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        fixture.select_json('["country:DNK", "country:KOR"]')
        players = fixture.teams[0].to_dict()["players"]
        edit = dict(id="country:DNK", players=players, badge="house:ravenclaw")
        fixture.save_lineup_json(json.dumps(dict(edit, save=True)))
        fixture.select_json('["country:JPN", "country:KOR"]')
        active = fixture.teams
        state = random.getstate()
        players[0]["name"] = "Captain"
        result = json.loads(fixture.save_lineup_json(json.dumps(dict(edit, save=False, badge=None))))
        self.assertIsNone(result["teams"])
        self.assertIsNone(result["releasedId"])
        self.assertIs(fixture.teams, active)
        self.assertEqual(result["entry"]["players"], players)
        self.assertIsNone(fixture.badges["country:DNK"])
        fixture.select_json('["country:DNK", "country:KOR"]')
        self.assertIs(fixture.teams[0], fixture.rosters["country:DNK"])
        self.assertEqual(fixture.teams[0].players[0].name, "Captain")
        self.assertEqual(random.getstate(), state)

    def test_replacing_imported_team_preserves_id_and_accepts_new_slot_order(self):
        fixture = MatchSetup()
        draft = dict(fixture.teams[0].to_dict(), name="Falcons")
        imported = dict(draft, players=draft["players"][::-1])
        result = json.loads(fixture.import_teams_json(json.dumps({"teams": [imported], "collectionOnly": True})))
        key = result["entries"][0]["id"]
        draft.update(id=None, name="FALCONS", save=True, replaceId=key)
        result = json.loads(fixture.save_lineup_json(json.dumps(draft)))
        self.assertEqual(result["entry"]["id"], key)
        self.assertEqual(result["entry"]["players"], draft["players"])
        self.assertIsNone(result["teams"])
        self.assertEqual(len(fixture.rosters), 1)

    def test_saved_side_can_move_between_built_in_and_custom_names(self):
        fixture = MatchSetup()
        fixture.select_json('["country:DNK", "country:KOR"]')
        home, away = fixture.teams
        players = home.to_dict()["players"]
        players[0]["name"] = "Captain"

        def save(name):
            payload = {"id": fixture.ids[0], "save": True, "name": name, "players": players}
            result = json.loads(fixture.save_lineup_json(json.dumps(payload)))
            self.assertIs(fixture.teams[0], fixture.rosters[fixture.ids[0]])
            self.assertIs(fixture.teams[1], away)
            self.assertEqual(result["teams"][0]["players"], players)
            self.assertEqual(len(fixture.rosters), 1)
            return result

        save("Denmark")
        self.assertEqual(save("Falcons")["releasedId"], "country:DNK")
        self.assertIn("country:DNK", fixture.catalogue)
        custom = fixture.ids[0]
        self.assertEqual(save(" Northern Falcons ")["entry"]["id"], custom)
        self.assertEqual(fixture.teams[0].name, "Northern Falcons")
        self.assertEqual(save("ravenclaw")["releasedId"], custom)
        self.assertNotIn(custom, fixture.catalogue)
        self.assertEqual(fixture.ids[0], "house:ravenclaw")
        self.assertEqual(fixture.teams[0].name, "Ravenclaw")

    def test_rename_and_removal_validate_before_changing_either_side(self):
        fixture = MatchSetup()
        home, away = fixture.teams
        team = dict(home.to_dict(), name="Owls")
        fixture.import_teams_json(json.dumps({"teams": [team], "side": "home"}))
        key = fixture.ids[0]
        fixture.import_teams_json(json.dumps({"teams": [dict(team, name="Falcons")], "collectionOnly": True}))
        before = fixture.setup_json()
        for name in ("", " FALCONS ", away.name.upper(), "a" * 61, None):
            with self.assertRaises(ValueError):
                fixture.save_lineup_json(json.dumps(dict(team, id=key, name=name, save=True)))
        for replacement in (None, "custom:unknown", *fixture.ids):
            with self.assertRaises(ValueError):
                fixture.remove_team_json(json.dumps({"id": key, "replacement": replacement}))
        with self.assertRaises(ValueError):
            fixture.remove_team_json(json.dumps({"id": fixture.ids[1]}))
        with self.assertRaises(ValueError):
            fixture.save_lineup_json(json.dumps(dict(team, id=key, name="Stars", players=[])))
        fixture.locked = True
        with self.assertRaises(ValueError):
            fixture.save_lineup_json(json.dumps(dict(team, id=key, name="Stars", save=True)))
        with self.assertRaises(ValueError):
            fixture.remove_team_json(json.dumps({"id": key, "replacement": "house:ravenclaw"}))
        self.assertEqual(fixture.setup_json(), before)

    def test_removing_built_in_releases_name_and_resets_only_that_side(self):
        fixture = MatchSetup()
        fixture.select_json('["country:DNK", "house:gryffindor"]')
        home, away = fixture.teams
        key = fixture.ids[1]
        fixture.save_lineup_json(json.dumps(dict(away.to_dict(), id=key, save=True)))
        saved = fixture.teams[1]
        result = json.loads(fixture.remove_team_json(json.dumps({"id": key})))
        self.assertEqual(result["releasedId"], key)
        self.assertEqual(result["teams"][1]["catalogueId"], key)
        self.assertIs(fixture.teams[0], home)
        self.assertIsNot(fixture.teams[1], saved)
        self.assertNotIn(key, fixture.rosters)
        self.assertIn(key, fixture.catalogue)

    def test_removing_a_club_preserves_other_saved_ids_and_lineups(self):
        fixture = MatchSetup()
        template = fixture.teams[0].to_dict()

        def create(name):
            data = dict(template, id=None, name=name, save=True)
            return json.loads(fixture.save_lineup_json(json.dumps(data)))["entry"]["id"]

        first, second = create("First"), create("Second")
        fixture.select_json(json.dumps([first, "house:ravenclaw"]))
        away = fixture.teams[1]
        fixture.remove_team_json(json.dumps({"id": first, "replacement": second}))
        self.assertIs(fixture.teams[0], fixture.rosters[second])
        self.assertIs(fixture.teams[1], away)
        self.assertNotIn(first, fixture.catalogue)
        fixture.locked = True
        third = create("Third")
        self.assertNotIn(third, (first, second))
        result = json.loads(fixture.remove_team_json(json.dumps({"id": third})))
        self.assertIsNone(result["teams"])
        self.assertEqual(fixture.rosters[second].name, "Second")

    def test_all_catalogue_names_can_be_saved_without_duplicate_choices(self):
        fixture = MatchSetup()
        template = fixture.teams[0].to_dict()
        teams = [dict(template, name=e.name) for e in fixture.catalogue.values()]
        fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": teams}))
        self.assertEqual(len(fixture.rosters), 241)
        self.assertEqual(len(fixture.catalogue), 241)
        fixture.save_lineup_json(json.dumps(dict(template, name="Additional team", id=None, save=True)))
        self.assertEqual(len(fixture.rosters), 242)
        self.assertEqual(len(fixture.catalogue), 242)

    def test_invalid_selection_preserves_fixture_and_randomness(self):
        fixture = MatchSetup()
        original = fixture.teams
        state = random.getstate()
        for ids in ([], ["country:DNK"], ["country:JPN", "country:JPN"],
                    ["country:JPN", "house:unknown"], [None, "country:KOR"]):
            with self.subTest(ids=ids), self.assertRaises(ValueError):
                fixture.select_json(json.dumps(ids))
        self.assertIs(fixture.teams, original)
        self.assertEqual(random.getstate(), state)

    def test_drafting_does_not_replace_a_team(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        original = fixture.setup_json()
        draft = json.loads(fixture.draft_json("country:DNK"))
        self.assertEqual(len(draft), 7)
        self.assertTrue(all(type(skill) is int and 1 <= skill <= 10 for skill in draft))
        with self.assertRaises(ValueError):
            fixture.draft_json("country:INVALID")
        self.assertEqual(fixture.setup_json(), original)

    def test_saved_players_reach_engine_and_follow_their_team(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        fixture.select_json('["country:DNK", "country:KOR"]')
        home, away = fixture.teams
        players = away.to_dict()["players"]
        players[0].update(name="  Zoë O'Neil  ", skill=10)
        players[-1].update(name="Jin", skill=1)
        state = random.getstate()
        saved = json.loads(fixture.save_lineup_json(json.dumps({"id": "country:KOR", "players": players, "save": True})))["teams"]
        self.assertEqual(state, random.getstate())
        self.assertIs(fixture.teams[0], home)
        self.assertEqual(saved[1]["players"][0]["name"], "Zoë O'Neil")
        self.assertEqual(fixture.teams[1].players[-1].skill, 1)
        self.assertEqual([p.to_dict() for p in fixture.teams[1].players], saved[1]["players"])
        simulate_match_json(fixture.teams)
        fixture.select_json('["country:DNK", "house:gryffindor"]')
        switched = json.loads(fixture.select_json('["country:KOR", "country:DNK"]'))
        self.assertEqual(switched, saved[::-1])
        self.assertNotEqual(away.players[0].name, "Zoë O'Neil")

    def test_invalid_edits_leave_cached_and_active_rosters_intact(self):
        fixture = MatchSetup()
        fixture.select_json('["country:DNK", "country:KOR"]')
        before = fixture.setup_json()
        players = fixture.teams[0].to_dict()["players"]
        players[0]["name"] = "Valid first edit"
        invalid = [{"id": "country:JPN", "players": players},
                   {"id": "country:DNK", "players": players[:-1]}]
        for change in ({"role": "Keeper"}, {"name": "  "}, {"name": None}, {"name": "a" * 61},
                       {"skill": 0}, {"skill": 11}, {"skill": 1.5}, {"skill": True}, {"skill": "1"}):
            invalid.append({"id": "country:DNK", "players": players[:-1] + [dict(players[-1], **change)]})
        for payload in invalid:
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                fixture.save_lineup_json(json.dumps(payload))
        self.assertEqual(fixture.setup_json(), before)
        fixture.select_json('["country:DNK", "country:KOR"]')
        self.assertEqual(fixture.setup_json(), before)

    def test_successive_requests_match_native_engine_and_random_state(self):
        self.addCleanup(random.setstate, random.getstate())
        teams = MatchSetup().teams
        random.seed(42)
        expected = [simulate_match_detailed(*teams).to_dict() for _ in range(3)]
        final_state = random.getstate()

        random.seed(42)
        actual = [json.loads(simulate_match_json(teams)) for _ in range(3)]
        self.assertEqual(actual, json.loads(json.dumps(expected)))
        self.assertEqual(random.getstate(), final_state)

    def test_imported_match_and_rematch_use_edited_rosters_without_mutating_them(self):
        self.addCleanup(random.setstate, random.getstate())
        fixture = MatchSetup()
        home, away = [team.to_dict() for team in fixture.teams]
        home["name"], away["name"] = "Northern Lights", "Oslo Owls"
        away["players"].reverse()
        fixture.import_teams_json(json.dumps({"teams": [home, away]}))
        away["players"][0].update(name="Mia", skill=10)
        fixture.save_lineup_json(json.dumps({"id": fixture.ids[1], "players": away["players"]}))
        before = fixture.setup_json()

        # Compare two successive games against the native engine from the same RNG state.
        state = random.getstate()
        games = [json.loads(simulate_match_json(fixture.teams)) for _ in range(2)]
        after = random.getstate()
        self.assertEqual(fixture.setup_json(), before)
        self.assertEqual([t.to_dict() for t in fixture.teams], [home, away])
        self.assertNotEqual(state, after)
        random.setstate(state)
        for game in games:
            expected = simulate_match_detailed(*fixture.teams)
            self.assertEqual(game, json.loads(json.dumps(expected.to_dict())))
            self.assertIn(game["snitch_catcher"], (home["name"], away["name"]))
            self.assertEqual(game["events"][-1]["team"], game["snitch_catcher"])
        self.assertEqual(random.getstate(), after)
