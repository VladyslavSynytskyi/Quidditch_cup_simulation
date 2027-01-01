"""Reproduce the match reference from the release, independent of the working tree."""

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
REFERENCE = ROOT / "tests" / "fixtures" / RELEASE / "matches.json"
CASES = ((1, None), (4, None), (7, None), (42, None), (42, 30), (84, 30))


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


def capture_release():
    # Run this script with -I so the release is the only project on the import path.
    archive = subprocess.check_output([
        "git", "archive", "--format=zip", RELEASE, "DenSKo.json", "engine",
        "models.py", "random_factors.py", "results.py",
    ], cwd=ROOT)
    with tempfile.TemporaryDirectory() as folder:
        with zipfile.ZipFile(io.BytesIO(archive)) as files:
            files.extractall(folder)
        sys.path.insert(0, folder)
        rosters = json.loads(Path(folder, "DenSKo.json").read_text(encoding="utf-8"))
        pairs = [capture_pair(rosters, seed, limit) for seed, limit in CASES]
        return {"release": RELEASE, "rosters": rosters, "pairs": pairs}


if __name__ == "__main__":
    if not sys.flags.isolated:
        raise SystemExit("Run python -I -B tests/match_reference.py")
    # Compare parsed reports so the committed copy can keep one event per line.
    captured = json.loads(json.dumps(capture_release()))
    if captured != json.loads(REFERENCE.read_text(encoding="utf-8")):
        output = ROOT / "dist" / f"matches-{RELEASE}.json"
        output.parent.mkdir(exist_ok=True)
        output.write_text(json.dumps(captured, indent=2) + "\n", encoding="utf-8")
        raise SystemExit(f"Reference differs from {RELEASE}. Review {output}")
    print(f"Match reference verified against {RELEASE}.")
