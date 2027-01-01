"""Reproduce match reports and cup saves using only the tagged simulator."""

import hashlib
import io
import json
import random
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
RELEASE = "v2.1.1"
FIXTURES = ROOT / "tests" / "fixtures" / RELEASE
MATCHES = FIXTURES / "matches.json"
CUPS = FIXTURES / "tournaments.zip"
CASES = ((1, None), (4, None), (7, None), (42, None), (42, 30), (84, 30))
CUP_SEED = 49
WORLD_CUPS = {f"{size}-{rules}": (size, rules)
              for size in (16, 32, 64) for rules in ("canon", "fifa")}
CUP_CASES = ("house", *WORLD_CUPS, "european")


def random_state_digest():
    """Include the entire generator state without storing 625 integers per match."""
    state = json.dumps(random.getstate(), separators=(",", ":"))
    return hashlib.sha256(state.encode("ascii")).hexdigest()


def capture_pair(rosters, seed, limit):
    from engine.simulation import simulate_match_detailed
    from models import Team

    teams = [Team.from_dict(roster) for roster in rosters]
    random.seed(seed)
    games = []
    for _ in range(2):
        result = simulate_match_detailed(*teams, time_limit=limit)
        games.append({"result": result.to_dict(), "random_state_sha256": random_state_digest()})
    return {"seed": seed, "time_limit": limit, "games": games}


def command(session, action, **fields):
    return json.loads(session.command_json(json.dumps(dict(action=action, **fields))))


def start_cup(root, case):
    from web.python.bridge import MatchSetup
    from web.python.house_cup import HouseCupSession
    from web.python.world_cup import WorldCupSession

    fixture = MatchSetup()
    session = HouseCupSession(fixture) if case == "house" else WorldCupSession(fixture)
    # Exclude the unrelated exhibition rosters created by MatchSetup.
    random.seed(CUP_SEED)
    if case == "house":
        draft = command(session, "setup", mode="temporary")
        command(session, "start", cupId=draft["cupId"])
    elif case == "european":
        clubs = json.loads((root / "European-Clubs-16.json").read_text(encoding="utf-8"))
        kickoff = json.loads((root / "European-Clubs-Cup.json").read_text(encoding="utf-8"))
        fixture.import_teams_json(json.dumps({"collectionOnly": True, "teams": clubs}))
        links = {slot["id"]: "link" for slot in kickoff["lineups"]}
        command(session, "restore", snapshot=kickoff, links=links)
    else:
        size, rules = WORLD_CUPS[case]
        command(session, "start", size=size, rules=rules)
    return session


def capture_cup(root, case):
    """Run uninterrupted. Store each frozen lineup and recording only once."""
    session = start_cup(root, case)
    middle = "simulate-next" if case == "house" else "simulate-groups"
    checkpoints = []
    frozen = None
    results = []
    for action in (None, "simulate-next", middle, "simulate-next", "finish-cup"):
        if action:
            command(session, action, cupId=session.cup_id, fixtureNumber=len(results) + 1,
                    confirmed=True)
        snapshot = command(session, "export", cupId=session.cup_id)["snapshot"]
        lineups = snapshot.pop("lineups")
        recordings = snapshot.pop("results")
        if frozen is None:
            frozen = lineups
        if lineups != frozen or recordings[:len(results)] != results:
            raise ValueError(f"{case} changed earlier recordings or lineups")
        results = recordings
        checkpoints.append({"action": action, "played": len(results), "snapshot": snapshot,
                            "random_state_sha256": random_state_digest()})
    return {"release": RELEASE, "seed": CUP_SEED, "lineups": frozen,
            "results": results, "checkpoints": checkpoints}


def capture_release():
    # Run this script with -I so the release is the only project on the import path.
    archive = subprocess.check_output([
        "git", "archive", "--format=zip", RELEASE, "DenSKo.json", "engine",
        "models.py", "random_factors.py", "results.py", "web/python",
        "world_population.csv", "European-Clubs-16.json", "European-Clubs-Cup.json",
    ], cwd=ROOT)
    with tempfile.TemporaryDirectory() as folder:
        with zipfile.ZipFile(io.BytesIO(archive)) as files:
            files.extractall(folder)
        sys.path.insert(0, folder)
        try:
            root = Path(folder)
            rosters = json.loads((root / "DenSKo.json").read_text(encoding="utf-8"))
            pairs = [capture_pair(rosters, seed, limit) for seed, limit in CASES]
            matches = {"release": RELEASE, "rosters": rosters, "pairs": pairs}
            cups = {case: capture_cup(root, case) for case in CUP_CASES}
            return json.loads(json.dumps(matches)), cups
        finally:
            sys.path.pop(0)


def read_cups():
    with zipfile.ZipFile(CUPS) as archive:
        return {Path(name).stem: json.loads(archive.read(name)) for name in archive.namelist()}


def verify_release():
    matches, cups = capture_release()
    output = ROOT / "dist"
    output.mkdir(exist_ok=True)
    differences = []
    if not MATCHES.exists() or matches != json.loads(MATCHES.read_text(encoding="utf-8")):
        path = output / f"matches-{RELEASE}.json"
        path.write_text(json.dumps(matches, indent=2) + "\n", encoding="utf-8")
        differences.append(path.name)
    if not CUPS.exists() or cups != read_cups():
        path = output / f"tournaments-{RELEASE}.zip"
        with zipfile.ZipFile(path, "w") as archive:
            for case, data in cups.items():
                entry = zipfile.ZipInfo(f"{case}.json")
                archive.writestr(entry, json.dumps(data, separators=(",", ":")), zipfile.ZIP_DEFLATED)
        differences.append(path.name)
    if differences:
        raise SystemExit(f"References differ from {RELEASE}. Review in dist/ " + ", ".join(differences))
    print(f"Match and tournament references verified against {RELEASE}.")


if __name__ == "__main__":
    if not sys.flags.isolated:
        raise SystemExit("Run python -I -B tests/release_reference.py")
    verify_release()
