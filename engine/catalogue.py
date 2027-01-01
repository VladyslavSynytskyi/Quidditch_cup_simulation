"""Built-in team identities shared by tournaments and the browser."""

import csv
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Optional


COUNTRY_DATA = Path(__file__).resolve().parents[1] / "world_population.csv"
HOUSE_NAMES = ("Gryffindor", "Slytherin", "Hufflepuff", "Ravenclaw")
# The legacy tournament API shares this list with the default standings table.
TEAM_NAMES = list(HOUSE_NAMES)


@dataclass(frozen=True)
class TeamIdentity:
    id: str
    name: str
    kind: str
    continent: Optional[str] = None


def country_rows(filename=COUNTRY_DATA):
    with open(filename, encoding="utf-8-sig", newline="") as source:
        yield from csv.DictReader(source)


def load_catalogue(filename=COUNTRY_DATA):
    """Keep the original country codes, including the four UK home nations."""
    entries = [TeamIdentity("house:" + name.lower(), name, "house") for name in HOUSE_NAMES]
    for row in country_rows(filename):
        code = row["CCA3"].strip()
        name = row["Country/Territory"].strip()
        continent = row["Continent"].strip()
        if not re.fullmatch("[A-Z]{3}", code) or not name or not continent:
            raise ValueError(f"Invalid country entry for {name!r} ({code!r})")
        entries.append(TeamIdentity("country:" + code, name, "country", continent))

    # Older roster files identify a team by its display name alone.
    if len({entry.id for entry in entries}) != len(entries):
        raise ValueError("Duplicate team ID in catalogue")
    if len({entry.name.casefold() for entry in entries}) != len(entries):
        raise ValueError("Duplicate team name in catalogue")
    return entries
