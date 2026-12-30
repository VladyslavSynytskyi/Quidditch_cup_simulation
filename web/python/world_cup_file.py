"""World Cup checkpoints. The frozen lineup order is the original draw."""

import re
from collections import Counter

from engine.tournaments import (SCHEDULE_INDICES, Tournament, get_team_allocation,
                                knockout_winner, ranked_names)
from web.python.tournament_file import checked_teams, restore_progress


HEADER = {"type": "quidditch-tournament", "version": 1, "format": "world-cup"}
CUSTOM_HEADER = {**HEADER, "version": 2, "draw": "custom"}


def played(cup):
    return sum(len(round_.results) for round_ in cup.rounds)


def progress(cup):
    groups = len(cup.teams) // 4
    places = 2 if cup.fifa_style else 1
    rounds = []
    current = next_fixture = None
    number = 0
    for position, round_ in enumerate(cup.rounds, 1):
        fixtures = []
        for index, (home, away) in enumerate(round_.fixtures):
            number += 1
            game = {"fixtureNumber": number, "team1": home, "team2": away, "score": None}
            if index < len(round_.results):
                result = round_.results[index]
                game.update(score=[result.team1_score, result.team2_score],
                            catcher=result.snitch_catcher, duration=result.duration)
                if round_.standings is None:
                    game["winner"] = knockout_winner(result)
            elif round_ is cup.current_round and index == len(round_.results):
                current, next_fixture = position, game
            fixtures.append(game)
        summary = {"roundNumber": position, "title": round_.title, "fixtures": fixtures}
        if round_.standings is not None:
            ranking = ranked_names(round_.standings)
            summary["standings"] = [dict(name=name, **round_.standings[name]) for name in ranking]
            summary["qualifiers"] = ranking[:places] if round_.next_fixture is None else []
        rounds.append(summary)

    return {
        "size": len(cup.teams), "rules": "fifa" if cup.fifa_style else "canon",
        "groupTimeLimit": cup.group_time_limit, "qualifiersPerGroup": places,
        "stage": cup.stage, "currentRound": current, "rounds": rounds,
        "played": played(cup), "totalFixtures": groups * (len(SCHEDULE_INDICES) + places) - 1,
        "nextFixture": next_fixture, "champion": cup.champion,
    }


def snapshot(cup, mode, lineups, *, custom_draw=False):
    header = CUSTOM_HEADER if custom_draw else HEADER
    return {
        **header, "mode": mode, "lineups": lineups, **progress(cup),
        "results": [game.to_dict() for round_ in cup.rounds for game in round_.results],
    }


def restore(data, fixture):
    """Build a candidate without drawing countries or generating any results."""
    if not isinstance(data, dict) or type(data.get("version")) is not int:
        raise ValueError("Expected a World Cup tournament file.")
    custom = data["version"] == 2
    header = CUSTOM_HEADER if custom else HEADER
    if any(data.get(k) != v for k, v in header.items()):
        raise ValueError("Unsupported World Cup tournament file.")
    size, rules, lineups = data.get("size"), data.get("rules"), data.get("lineups")
    if type(size) is not int or size not in (16, 32, 64) or rules not in ("fifa", "canon"):
        raise ValueError("Invalid World Cup size or rules.")
    if not isinstance(lineups, list) or len(lineups) != size:
        raise ValueError(f"Expected {size} World Cup lineups.")
    names = {}
    used = set()
    builtins = {fixture._name_key(e.name) for e in fixture.catalogue.values() if e.kind != "custom"}
    continents = Counter()
    for slot in lineups:
        key = slot.get("id") if isinstance(slot, dict) else None
        entry = fixture.catalogue.get(key) if isinstance(key, str) else None
        if custom and isinstance(key, str) and re.fullmatch(r"custom:[1-9][0-9]*", key):
            name = slot.get("name")
            if (not isinstance(name, str) or not 1 <= len(name) <= 60 or not name.isprintable()
                    or name.strip() != name or fixture._name_key(name) in builtins
                    or data.get("mode") != "mine" or slot.get("source") != "linked"):
                raise ValueError("Invalid custom club in the World Cup draw.")
        elif entry and (entry.kind == "country" or (custom and entry.kind == "house")):
            name = entry.name
            continents[entry.continent] += 1
        else:
            raise ValueError("Invalid team in the World Cup draw.")
        normalized = fixture._name_key(name)
        if key in names or normalized in used:
            raise ValueError("Each team must have a unique ID and name.")
        used.add(normalized)
        names[key] = name
    if not custom and continents != get_team_allocation(size):
        raise ValueError("The country draw does not match the World Cup continent allocation.")
    teams = checked_teams(lineups, data.get("mode"), fixture.checked_badge, names)
    cup = Tournament(teams, fifa_style=rules == "fifa")
    return restore_progress(data, cup, header, progress)
