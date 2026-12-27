import tempfile
import unittest
from pathlib import Path

from engine.catalogue import COUNTRY_DATA, load_catalogue
from engine.tournaments import TEAM_NAMES, load_countries_by_continent


class CatalogueTests(unittest.TestCase):
    def test_catalogue_covers_tournament_teams(self):
        entries = load_catalogue()
        houses = [item for item in entries if item.kind == "house"]
        countries = [item for item in entries if item.kind == "country"]
        self.assertEqual([item.name for item in houses], TEAM_NAMES)
        self.assertEqual(len(houses), 4)
        self.assertEqual(len(countries), 237)
        regions, _ = load_countries_by_continent(COUNTRY_DATA)
        self.assertCountEqual(
            [(item.name, item.continent) for item in countries],
            [(name, region) for region, names in regions.items() for name in names],
        )

    def test_home_nations_keep_separate_ids(self):
        names = {item.id: item.name for item in load_catalogue()}
        self.assertEqual([names["country:" + code] for code in ("ENG", "SCT", "WLS", "NIR")],
                         ["England", "Scotland", "Wales", "Northern Ireland"])

    def test_country_id_survives_a_display_name_change(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "teams.csv"
            path.write_text("CCA3,Country/Territory,Continent\nDNK,Danmark,Europe\n", encoding="utf-8")
            entry = next(item for item in load_catalogue(path) if item.name == "Danmark")
            self.assertEqual(entry.id, "country:DNK")

    def test_ambiguous_or_invalid_entries_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "teams.csv"
            for record in ("DNK,Other,Europe", "ABC,Denmark,Europe", "ABC,Ravenclaw,Europe",
                           "A/B,Other,Europe", "ABC,,Europe", "ABC,Other,"):
                with self.subTest(record=record):
                    path.write_text("CCA3,Country/Territory,Continent\nDNK,Denmark,Europe\n" + record,
                                    encoding="utf-8")
                    with self.assertRaises(ValueError):
                        load_catalogue(path)
