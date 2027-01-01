"""World Cup checkpoints. The frozen lineup order is the original draw."""

import re
from collections import Counter

from engine.brackets import knockout_winner, qualifiers_per_group
from engine.draws import get_team_allocation
from engine.standings import ranked_names
from engine.tournaments import SCHEDULE_INDICES, Tournament
from web.python.bridge import checked_team_name
from web.python.tournament_file import checked_teams, restore_progress


HEADER = {"type": "quidditch-tournament", "version": 1, "format": "world-cup"}
CUSTOM_HEADER = {**HEADER, "version": 2, "draw": "custom"}


def played(cup):
    return sum(len(round_.results) for round_ in cup.rounds)


def progress(cup):
    groups = len(cup.teams) // 4
    places = qualifiers_per_group(cup.fifa_style)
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
    if any(data.get(k) != v for k, v in header.items()) or (not custom and "draw" in data):
        raise ValueError("Unsupported World Cup tournament file.")
    size, rules, lineups = data.get("size"), data.get("rules"), data.get("lineups")
    if type(size) is not int or size not in (16, 32, 64) or rules not in ("fifa", "canon"):
        raise ValueError("Invalid World Cup size or rules.")
    if not isinstance(lineups, list) or len(lineups) != size:
        raise ValueError(f"Expected {size} World Cup lineups.")
    names = _draw_names(lineups, data.get("mode"), custom, fixture)
    teams = checked_teams(lineups, data.get("mode"), fixture.checked_badge, names)
    cup = Tournament(teams, fifa_style=rules == "fifa")
    return restore_progress(data, cup, header, progress)


def _draw_names(lineups, mode, custom, fixture):
    # Only built-in IDs travel between sessions. A club's name comes from
    # the file, even when a local club happens to have the same ID.
    builtins = {e.id: e for e in fixture.catalogue.values() if e.kind != "custom"}
    reserved = {fixture._name_key(e.name) for e in builtins.values()}
    names, positions = {}, {}
    continents = Counter()
    for index, slot in enumerate(lineups):
        position = f"Group {index // 4 + 1}, position {index % 4 + 1}"
        key = slot.get("id") if isinstance(slot, dict) else None
        if not isinstance(key, str):
            raise ValueError(f"{position} needs a team ID.")
        if key in names:
            raise ValueError(f"{position} repeats the team ID for {names[key]}.")
        entry = builtins.get(key)
        if entry and (custom or entry.kind == "country"):
            name = entry.name
            if slot.get("name") != name:
                raise ValueError(f"{position} must use the name {name} for this ID.")
            continents[entry.continent] += 1
        elif custom and re.fullmatch(r"custom:[1-9][0-9]*", key):
            name = checked_team_name(slot.get("name"))
            if fixture._name_key(name) in reserved:
                raise ValueError(f"{position} uses a country or house name for a custom club.")
            if mode != "mine" or slot.get("source") != "linked":
                raise ValueError(f"{position} must be a club from My Teams at kickoff.")
        else:
            raise ValueError(f"{position} has an invalid team ID for this draw.")
        normalized = fixture._name_key(name)
        if normalized in positions:
            raise ValueError(f"{position} repeats the team name from {positions[normalized]}.")
        positions[normalized] = position
        names[key] = name
    if not custom and continents != get_team_allocation(len(lineups)):
        raise ValueError("The country draw does not match the World Cup continent allocation.")
    return names
