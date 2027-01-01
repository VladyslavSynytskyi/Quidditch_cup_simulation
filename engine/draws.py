"""Population-weighted World Cup draws and partial group replacements."""

import random
from collections import defaultdict

from engine.catalogue import COUNTRY_DATA, country_rows


def _population(row):
    # Custom draws may still use the original 2022 column.
    value = row.get("Population", row.get("2022 Population"))
    try:
        return int(value.replace(",", ""))
    except (ValueError, AttributeError):
        return 0


def load_countries_by_continent(filename):
    """Return country names and positive weights in the same CSV order."""
    countries = defaultdict(list)
    populations = defaultdict(list)
    for row in country_rows(filename):
        country = row["Country/Territory"]
        continent = row["Continent"]
        population = _population(row)
        if population > 0:
            countries[continent].append(country)
            populations[continent].append(population)
    return countries, populations


def get_team_allocation(n_teams):
    """Keep the regional draw order and assign remaining places to Europe."""
    allocation = {
        "Oceania": round(n_teams * 0.05),
        "North America": round(n_teams * 0.08),
        "South America": round(n_teams * 0.10),
        "Africa": round(n_teams * 0.12),
        "Asia": round(n_teams * 0.25),
    }
    allocation["Europe"] = n_teams - sum(allocation.values())
    return allocation


def pick_random_teams_by_continent(n_teams, filename=COUNTRY_DATA):
    """Retry duplicates and keep countries in first-pick order until the shuffle."""
    countries, populations = load_countries_by_continent(filename)
    chosen = []
    for region, target in get_team_allocation(n_teams).items():
        names = countries[region]
        count = min(target, len(names))
        selected = {}
        while len(selected) < count:
            pick = random.choices(names, weights=populations[region], k=1)[0]
            selected[pick] = None
        chosen.extend(selected)
    return chosen


def draw_world_cup(num_teams):
    """Draw the field in group order before choosing the teams' lineups."""
    if num_teams not in (16, 32, 64):
        raise ValueError("A World Cup requires 16, 32 or 64 teams.")
    names = pick_random_teams_by_continent(num_teams)
    random.shuffle(names)
    return names


def _replacement_pool(size, retained, excluded):
    """Only retained countries occupy places. Neither set can be drawn again."""
    countries, populations = load_countries_by_continent(COUNTRY_DATA)
    blocked = set(retained).union(excluded)
    pools = {}
    regions = []
    for region, target in get_team_allocation(size).items():
        occupied = sum(name in retained for name in countries[region])
        # Manual picks may already exceed the region's allocation.
        places = max(0, target - occupied)
        entries = zip(countries[region], populations[region])
        pools[region] = [(name, weight) for name, weight in entries if name not in blocked]
        regions.extend([region] * min(places, len(pools[region])))
    return regions, pools


def draw_replacements(size, count, retained, excluded=()):
    """Sample open regional places, then draw countries without replacement."""
    regions, pools = _replacement_pool(size, retained, excluded)
    if len(regions) < count:
        raise ValueError("Not enough unused countries for this draw.")
    picks = []
    for region in random.sample(regions, count):
        pool = pools[region]
        weights = [weight for _, weight in pool]
        index = random.choices(range(len(pool)), weights=weights, k=1)[0]
        name, _ = pool.pop(index)
        picks.append(name)
    return picks
