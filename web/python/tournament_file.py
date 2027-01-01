"""House Cup files and validation shared by both tournament formats."""

import base64
import binascii
from dataclasses import asdict, fields

from engine.catalogue import HOUSE_NAMES
from engine.results import MatchEvent, MatchResult, MatchStatistics
from engine.standings import init_results_table, ranked_names, update_standings
from engine.tournaments import Tournament
from web.python.bridge import checked_roster


HOUSES = {"house:" + name.lower(): name for name in HOUSE_NAMES}
EVENT_FIELDS = {field.name for field in fields(MatchEvent)}
RESULT_FIELDS = {field.name for field in fields(MatchResult)}
HEADER = {
    "type": "quidditch-tournament", "version": 1, "format": "house-cup",
    "rules": "round-robin-1-half-0", "houseOrder": list(HOUSE_NAMES),
}


def previous_ranks(cup):
    """Compare each group to its last played table, including after a restore."""
    ranks = {}
    for group in cup.rounds:
        # The opening draw order isn't a competitive ranking.
        if group.standings is None or len(group.results) < 2:
            continue
        table = init_results_table(group.standings, cup.fifa_style)
        for result in group.results[:-1]:
            update_standings(table, result, cup.fifa_style)
        ranks.update({name: rank for rank, name in enumerate(ranked_names(table), 1)})
    return ranks


def progress(cup):
    """The same derived fields appear on the dashboard and in a checkpoint."""
    group = cup.rounds[0]
    schedule = []
    for number, (home, away) in enumerate(group.fixtures, 1):
        score = None
        if number <= len(group.results):
            result = group.results[number - 1]
            score = [result.team1_score, result.team2_score]
        schedule.append({"fixtureNumber": number, "team1": home, "team2": away, "score": score})
    return {
        "schedule": schedule,
        "nextFixture": schedule[len(group.results)] if cup.next_fixture else None,
        "standings": [{"name": name, **group.standings[name]} for name in ranked_names(group.standings)],
        "champion": cup.champion,
    }


def snapshot(cup, mode, lineups):
    return {
        **HEADER, "mode": mode, "lineups": lineups, **progress(cup),
        "results": [result.to_dict() for result in cup.rounds[0].results],
    }


def _check_png(badge):
    # Check the embedded container before asking a browser to decode the pixels.
    try:
        image = base64.b64decode(badge.split(",", 1)[1], validate=True)
    except binascii.Error as error:
        raise ValueError("Invalid PNG encoding.") from error
    if (image[:16] != b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR" or
            not all(0 < int.from_bytes(image[i:i+4], "big") <= 4096 for i in (16, 20))):
        raise ValueError("Invalid PNG header or dimensions.")
    offset = 8
    pixels = False
    while offset + 12 <= len(image):
        size = int.from_bytes(image[offset:offset+4], "big")
        kind = image[offset+4:offset+8]
        end = offset + 8 + size
        if end + 4 > len(image) or binascii.crc32(image[offset+4:end]) != int.from_bytes(image[end:end+4], "big"):
            break
        if kind == b"IDAT" and size:
            pixels = True
        if kind == b"IEND":
            if pixels and size == 0 and end + 4 == len(image):
                return
            break
        offset = end + 4
    raise ValueError("The PNG badge is incomplete or damaged.")


def checked_teams(lineups, mode, check_badge, names):
    if mode not in ("mine", "temporary") or not isinstance(lineups, list) or len(lineups) != len(names):
        raise ValueError(f"Expected a lineup mode and {len(names)} teams.")
    teams = {}
    for slot, (key, name) in zip(lineups, names.items()):
        if (not isinstance(slot, dict) or set(slot) != {"id", "name", "source", "players", "badge"}
                or slot["id"] != key or slot["name"] != name or slot["source"] not in ("linked", "private")
                or (mode == "temporary" and slot["source"] != "private")):
            raise ValueError(f"Invalid team or lineup source for {name}.")
        team = checked_roster(name, slot["players"])
        if team.to_dict()["players"] != slot["players"]:
            raise ValueError(f"Invalid player data for {name}.")
        badge = check_badge(slot["badge"])
        if badge and badge.startswith("data:"):
            _check_png(badge)
        teams[name] = team
    return teams


def _text(value):
    return isinstance(value, str) and 0 < len(value) <= 4096 and bool(value.strip())


def _integer(value, low, high):
    return type(value) is int and low <= value <= high


def _check_details(kind, details, acting, defending):
    if not isinstance(details, dict):
        raise ValueError("Missing event details.")
    if kind in ("penalty_saved", "penalty_scored"):
        if (set(details) != {"chaser", "keeper"}
                or details["chaser"] not in [p.name for p in acting.players if p.role == "Chaser"]
                or details["keeper"] not in [p.name for p in defending.players if p.role == "Keeper"]):
            raise ValueError("Penalty players do not match the lineups.")
    elif kind == "weather_timeout":
        limits = {"Sunny": (5, 15), "Rainy": (5, 60), "Cloudy": (10, 30)}
        if (set(details) != {"weather", "duration"} or not isinstance(details["weather"], str)
                or details["weather"] not in limits or not _integer(details["duration"], *limits[details["weather"]])):
            raise ValueError("Invalid weather break.")
    elif kind == "strategic_timeout":
        limits = {"duration": (5, 600), "calling_boost": (2, 2), "opponent_boost": (1, 1),
                  "calling_attacks": (5, 10), "opponent_attacks": (5, 10)}
        if set(details) != set(limits) or any(not _integer(details[k], *limits[k]) for k in limits):
            raise ValueError("Invalid strategic timeout.")
    elif details:
        raise ValueError("Unexpected event details.")


def _check_timing(event, previous):
    """Keep simultaneous events in the order produced by the match engine."""
    kind = event.type
    before = previous.type if previous else None
    elapsed = event.minute - (previous.minute if previous else 0)
    if before == "referee_bias":
        if elapsed or not ((kind == "goal" and event.team == previous.team)
                           or (kind == "save" and event.team != previous.team)):
            raise ValueError("Referee decision does not match the attack.")
    elif before == "weather_timeout":
        if elapsed or kind not in ("referee_bias", "goal", "save"):
            raise ValueError("Missing attack after a weather break.")
    elif kind == "time_limit":
        # A step of 1–5 minutes must cross the limit. The clock is clamped,
        # so a final attack and the expiry can share minute 240.
        if not 0 <= elapsed < 5:
            raise ValueError("Invalid time before the match limit.")
    elif kind == "strategic_timeout":
        if before not in ("goal", "save") or elapsed != event.details["duration"]:
            raise ValueError("Unexpected strategic timeout.")
    elif kind in ("penalty_scored", "penalty_saved"):
        if before not in ("goal", "save", "strategic_timeout") or elapsed:
            raise ValueError("Unexpected penalty.")
    elif kind == "weather_timeout" and not previous:
        raise ValueError("Weather breaks require a previous attack.")
    elif not 1 <= elapsed - event.details.get("duration", 0) <= 5:
        raise ValueError("Invalid time between plays.")


def _recording(data, home, away, time_limit):
    names = (home.name, away.name)
    teams = (home, away)
    if not isinstance(data, dict) or (data.get("team1"), data.get("team2")) != names:
        raise ValueError("Results must follow the scheduled fixtures in order.")
    factors = data.get("random_factors")
    if not isinstance(factors, list) or len(factors) != 9 or not all(map(_text, factors)):
        raise ValueError("Missing or invalid match conditions.")
    plays = data.get("events")
    if not isinstance(plays, list) or not plays:
        raise ValueError("The recording has no events.")
    stats = (MatchStatistics(), MatchStatistics())
    score = [0, 0]
    events = []
    for play in plays:
        if not isinstance(play, dict) or set(play) != EVENT_FIELDS:
            raise ValueError("Invalid match event.")
        event = MatchEvent(**play)
        kind = event.type
        valid_team = event.team is None if kind in ("weather_timeout", "time_limit") else event.team in names
        if type(event.minute) is not int or not _text(event.description) or not valid_team:
            raise ValueError("Invalid event time, description or team.")
        if kind == "time_limit" and event.minute != time_limit:
            raise ValueError("This match cannot expire at that time.")
        if time_limit is not None and (event.minute > time_limit or kind == "strategic_timeout"
                                       or (kind == "weather_timeout" and event.minute == time_limit)):
            raise ValueError("Invalid play for a timed group match.")
        side = 0 if event.team == names[0] else 1
        other = 1 - side
        _check_details(kind, event.details, teams[side], teams[other])
        _check_timing(event, events[-1] if events else None)

        if kind == "goal":
            stats[side].attacks += 1
            stats[side].goals += 1
        elif kind == "save":
            stats[other].attacks += 1
            stats[side].saves += 1
        elif kind in ("penalty_scored", "penalty_saved"):
            stats[side].penalties_awarded += 1
            stats[side].penalties_scored += int(kind == "penalty_scored")
        elif kind not in ("weather_timeout", "strategic_timeout", "referee_bias", "snitch_caught", "time_limit"):
            raise ValueError("Unknown match event.")
        if (kind in ("snitch_caught", "time_limit")) != (len(events) == len(plays) - 1):
            raise ValueError("A catch or time limit must end the recording.")
        points = 150 if kind == "snitch_caught" else 10 if kind in ("goal", "penalty_scored") else 0
        score[side] += points
        if (type(event.points) is not int or event.points != points or event.score != score
                or any(type(n) is not int for n in event.score)):
            raise ValueError("Event score does not match the plays.")
        event.score = tuple(score)
        events.append(event)

    result = MatchResult(*names, *score, events[-1].team, events[-1].minute, *stats, factors, events)
    for key, expected in (("team1_stats", stats[0]), ("team2_stats", stats[1])):
        if data.get(key) != asdict(expected) or any(type(n) is not int for n in data[key].values()):
            raise ValueError("Match statistics do not match the recording.")
    if (set(data) != RESULT_FIELDS or data["snitch_catcher"] != result.snitch_catcher
            or any(type(data[k]) is not int or data[k] != getattr(result, k)
                   for k in ("duration", "team1_score", "team2_score"))):
        raise ValueError("Match result does not match the recording.")
    return result


def restore(data, check_badge):
    """Build a separate candidate. No active session or team is modified."""
    if (not isinstance(data, dict) or type(data.get("version")) is not int
            or any(data.get(k) != v for k, v in HEADER.items())):
        raise ValueError("Expected a version 1 House Cup tournament file.")
    cup = Tournament(checked_teams(data.get("lineups"), data.get("mode"), check_badge, HOUSES))
    return restore_progress(data, cup, HEADER, progress)


def restore_progress(data, cup, header, summarize):
    """Rebuild the schedule in engine order and verify every derived field."""
    results = data.get("results")
    if not isinstance(results, list):
        raise ValueError("Expected a list of completed matches.")
    for number, result in enumerate(results, 1):
        if not cup.next_fixture:
            raise ValueError("Unexpected results after the tournament ended.")
        home, away = cup.next_fixture
        limit = cup.group_time_limit if cup.stage == "groups" else None
        try:
            cup.record_result(_recording(result, cup.teams[home], cup.teams[away], limit))
        except ValueError as error:
            raise ValueError(f"Match {number}: {error}") from error
    expected = summarize(cup)
    if set(data) != set(header) | {"mode", "lineups", "results"} | set(expected):
        raise ValueError("Unexpected or missing tournament fields.")
    for key, value in expected.items():
        if data[key] != value or _has_boolean(data[key]):
            raise ValueError(f"The saved {key} does not match the recorded fixtures.")
    return cup


def _has_boolean(value):
    # In Python, True compares equal to 1 and False to 0.
    if isinstance(value, dict):
        return any(map(_has_boolean, value.values()))
    if isinstance(value, list):
        return any(map(_has_boolean, value))
    return isinstance(value, bool)
