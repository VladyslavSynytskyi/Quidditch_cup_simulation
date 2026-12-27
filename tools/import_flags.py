"""Refresh local SVGs with python -m tools.import_flags dist/flag-icons-7.10.0.tgz."""

import argparse
import json
import tarfile
from pathlib import Path

from engine.catalogue import load_catalogue


FLAGS = Path(__file__).resolve().parents[1] / "web" / "assets" / "flags"

# Match the project's territory names, including its NFK entry for the
# Northern Mariana Islands. Only these names differ in flag-icons 7.10.0.
ALIASES = {
    "British Virgin Islands": "vg",
    "Brunei": "bn",
    "Cape Verde": "cv",
    "Curacao": "cw",
    "Czech Republic": "cz",
    "DR Congo": "cd",
    "Ivory Coast": "ci",
    "Micronesia": "fm",
    "Palestine": "ps",
    "Reunion": "re",
    "Saint Barthelemy": "bl",
    "Turkey": "tr",
    "United States": "us",
    "United States Virgin Islands": "vi",
    "Vatican City": "va",
}


def import_flags(archive):
    with tarfile.open(archive, "r:gz") as package:
        countries = json.load(package.extractfile("package/country.json"))
        codes = {entry["name"]: entry["code"] for entry in countries}
        codes.update(ALIASES)
        files = {"LICENSE.txt": package.extractfile("package/LICENSE").read()}
        for team in load_catalogue():
            # The original exhibition teams already have hand-drawn shields.
            if team.kind != "country" or team.id in ("country:DNK", "country:KOR"):
                continue
            code = codes[team.name]
            asset = package.extractfile(f"package/flags/1x1/{code}.svg")
            files[team.id.split(":")[1] + ".svg"] = asset.read()

    FLAGS.mkdir(parents=True, exist_ok=True)
    for name, contents in files.items():
        (FLAGS / name).write_bytes(contents)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    import_flags(parser.parse_args().archive)
