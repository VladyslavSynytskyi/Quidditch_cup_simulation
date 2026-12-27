# Quidditch Cup Simulation

Play an exhibition match with countries, houses or your own teams in
the browser. Use the command line to create teams and run full tournaments.
Both interfaces use the same Python match engine.

See the [development roadmap](ROADMAP.md) for completed milestones and upcoming work.

## Features

- **Player and Team management** – Create teams manually or generate random ones.
- **Random match factors** – Weather, injuries, crowd support, referee bias, and more influence the outcome of matches.
- **Match simulation** – Play out a single match with detailed highlights and statistics.
- **Browser playback** – Watch a custom matchup, step through highlights, replay the recording or start a rematch.
- **Tournament formats** – Run a quick 4-team round robin for Hogwarts houses or a World Cup style event with 16/32/64 teams picked from `world_population.csv`.

## Getting Started

For local use, install Python 3 and open a terminal in the repository root.
No extra packages are required. If your system uses `python3` or `py`, use
that command in place of `python` below.

### Browser preview

Start a local web server with

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local preview](http://127.0.0.1:8000/web/) in a modern browser.
The first launch needs internet access to download Pyodide from
`cdn.jsdelivr.net`. The match runs in a background worker in your browser
using the same engine as the CLI.

### Navigate the simulator

**Exhibition** opens by default. **Teams** opens a read-only directory
where you can browse badges, search by name or country code, and filter
countries, houses and imported custom teams. You can also open the
[local Teams view](http://127.0.0.1:8000/web/#teams) directly.

Use the header or your browser's Back and Forward buttons to switch views.
Leaving a live match or replay pauses it. Return to **Exhibition** and
select **Resume** to continue. Navigation keeps your matchup, report tab,
highlight filter and directory search in the current session.

### Choose teams

Start with Denmark and South Korea or select **Change team** on either side.
Browse **Countries** or **Houses**, search by name, or enter a three-letter
code such as `JPN` and press Enter. You can play a house against a country.
**Random team** picks a replacement from the current search results and
filter, keeping the other side's lineup intact. For example, choose
**Houses** and then **Random team** for a surprise house opponent.
**Random matchup** picks two new teams before kickoff or at full time.
You can review the new lineups before starting the match.

### Edit a lineup

Denmark and South Korea start with the saved lineups from `DenSKo.json`.
The first time you pick any other team, the simulator generates seven
players with random skills. Players are identified by their positions,
such as Chaser 1, Beater 2, Keeper and Seeker.

Select **Edit lineup** in the header of either starting lineup card.
Enter optional names and adjust skills from 1 to 10.
Leave a name blank to use the position. The average updates as you move the sliders.
Every team keeps three Chasers, two Beaters, a Keeper and a Seeker.

- **Random skills** keeps the names you entered and rerolls the skills.
- **Change badge** previews a local PNG, JPEG or WebP up to 5 MB.
  The browser crops the centre square to fit the shield. **Use default**
  restores the built-in badge or the neutral shield for a custom team.
- **Clear names** removes all custom names from the draft and keeps the skills.
- **Reset** restores the lineup you started editing. **Cancel** discards
  the draft and closes the editor.
- **Save lineup** applies the changes to that team for the current session.
  Rematches and switching teams keep your edits. Export before reloading
  if you want to keep them.

At full time, open **Lineups** to edit either team. Saving changes clears
the previous report and replay. The editor is unavailable during playback.

### Import and export teams

Use **Import** and **Export** beside **Starting lineups** before kickoff
or in **Lineups** at full time. Files are processed locally in your browser.

- **Export** lets you select one or both teams and enter a file name.
  **Save as…** opens a dialog to choose the folder and confirm the name.
  If your browser offers **Download JSON** instead, its download settings
  determine where the file goes. The simulator adds `.json` if needed and
  includes names, positions, skills and custom badges in one file.
- **Import** previews a JSON file up to 10 MB. Try the included
  `DenSKo.json` or a file saved by the CLI. For a single team, choose
  home or away. For a larger list, the first two teams play. You can
  find all imported teams by name under **Change team**.
- Confirming an import replaces lineups and badges with matching team
  names and clears the previous match. Cancelling or loading an invalid
  file leaves the match intact.

The file is a JSON list of teams. Each needs a unique name and seven
players with the usual positions and whole-number skills from 1 to 10.
Team and player names can contain up to 60 characters. The browser
embeds each custom badge as a 192 × 192 PNG data URL in an optional
`badge` field. External image links are rejected. The CLI can load
exported rosters, but saving them again in the CLI drops custom images.

### Try a custom matchup

1. Pick a country and a house with **Change team**, or import a pair of
   teams. To create your own clubs, export both teams, change each team's
   top-level `name` in the JSON file and import it again. New names get a
   neutral shield unless the file includes a custom badge.
2. Open **Edit lineup** for each side. Name the Seekers, adjust the skill
   sliders and add badges. Select **Save lineup** after editing each team.
3. Choose **Simulate match**, pause and open **Lineups** to check the
   starting players. **Conditions** lists temporary match effects. These
   leave the saved skills unchanged.
4. Return to **Overview**, select **Scoring plays** and use **Next highlight**
   to step through the score. The final highlight names the Seeker who
   caught the Snitch if you gave them a name. The final score decides the
   winner, even if the other team caught the Snitch.
5. At full time, open **Lineups** and **Export** to keep the teams across
   reloads. A team file saves the lineups and custom badges. The match
   recording stays in the current tab.

### Play a match

Compare the starting lineups, then select
**Simulate match**. The clock, score, statistics and highlights update as
each recorded event plays. Choose 0.5×, 1×, 2×, 4× or 8×. The default
1× shows about one match minute per second. Long breaks are shortened.

New highlights appear at the bottom of the list. Use **Next highlight**
to jump to the next event matching the current filter. Pause first to step
through plays at your own pace. The score and statistics include every
play, even those hidden by a filter. **Skip to end** opens the final report.

During playback, including pauses and replays, you can review **Conditions**
and **Lineups**. Team changes, edits and file actions unlock at full time.
Penalty commentary names the Chaser who scored or the Keeper who saved
the shot. Regular goals and saves count toward the team.

| At full time | What happens |
| --- | --- |
| **Replay** | Starts the same recording at 0–0 with the original conditions, events and result. |
| **Rematch** | Runs a fresh simulation with the same teams, players, base skills and badges. The new recording replaces the previous one. |
| **Change team** or **Random matchup** | Clears the report and replay when you select a new fixture. Selecting a team again on either side restores its lineup and badge. |
| **Save lineup** or **Import** | Saving a changed lineup or confirming a valid import clears the report and replay. |
| **Export**, cancel or save an unchanged lineup | Keeps the report and replay available. |

If startup fails, check that you opened the HTTP link and that the server
can access both `web/` and `engine/`. Opening `index.html` directly from disk
won't start the worker. Check your connection to jsDelivr and select
**Try again**. Press Ctrl+C in the terminal to stop the server.

### Command line

```bash
python main.py
```

Follow the menu prompts to create teams, save or load them, simulate matches,
or start tournaments. The CLI works offline.

To simulate a Hogwarts House Cup, follow these steps.

1. Choose **Play a tournament** from the menu.
2. Enter `4` when asked for the number of teams.
3. Watch the simulated matches and view the standings.

## Package the browser preview

Run this command from the repository root to build a ZIP for a static host.

```bash
python tools/build_web.py
```

Extract `dist/quidditch-cup.zip` and serve the entire extracted folder.
For a local check, run the web server command above inside that folder
and open [the site root](http://127.0.0.1:8000/). It redirects to `./web/`
and also works when the site lives under a project subdirectory.

Keep the directory structure intact. The browser loads files listed in
`web/engine-files.json`, including Python modules outside `web/`. Keep
`.nojekyll` when using [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
so files such as `engine/__init__.py` are served unchanged. Building the
ZIP does not publish it. Visitors to a hosted copy need a browser and
access to jsDelivr. They don't need to install Python.

## Run the tests

From the repository root, run the Python suite, including a match played
from an isolated copy of the extracted ZIP.

```bash
python -m unittest discover -v
```

With the local server running from the repository root, open each test page
and look for **All checks passed**.

- [Playback tests](http://127.0.0.1:8000/tests/playback.html) check the clock,
  speeds, event order, filters and playback controls without downloading Pyodide.
- [Browser integration tests](http://127.0.0.1:8000/tests/browser.html) check
  team selection, lineup editing, team files, custom badges and playback
  using the real worker and engine. They follow two imported teams through
  a match, replay, rematch and a switch to the opposite side. They also
  check layout at 1280 and 375 pixels wide. File dialogs are simulated so
  the tests can run without writing to your Downloads folder.

Open the [badge gallery](http://127.0.0.1:8000/tests/badges.html) to inspect
the four house emblems, the custom team shield and every country badge.
The gallery checks that the browser can decode each image.

## Project Structure

- `models.py` – Definitions of `Player` and `Team` with helper functions for random creation.
- `engine/catalogue.py` – Built-in team identities and the shared country data reader.
- `engine/simulation.py` – `simulate_match_detailed()` runs a match silently and returns a `MatchResult`.
- `results.py` – Match results, statistics and ordered events for playback.
- `cli/matches.py` – `simulate_match()` plays and reports a fresh match. `print_match_result(result)` displays an existing result without rerunning it.
- `simulation.py` – Preserves the original imports for existing callers.
- `random_factors.py` – Implements the random factors that modify player skills and match flow.
- `engine/tournaments.py` – Tournament schedules, standings, qualification and knockout rounds.
- `cli/tournaments.py` – Interactive tournament prompts and reports.
- `tournaments.py` – Preserves the original tournament imports.
- `world_population.csv` – Country data used to randomly select teams for large tournaments.
- `DenSKo.json` – Example JSON file containing two premade teams.
- `main.py` – Command-line interface that ties everything together.
- `web/` – Browser interface, playback controls, worker and Python bridge.
- `web/js/identity.js` – Maps catalogue IDs to bundled badges.
- `tools/build_web.py` – Builds the static site archive.
- `tests/` – Python suite and browser test pages.

## Team catalogue

`engine.catalogue.load_catalogue()` lists the four houses and the countries
and territories in `world_population.csv`. Each entry has an ID, a display
name, a kind and, for countries, a continent. Country IDs use the CSV's
three-letter codes, such as `country:DNK`. Houses use IDs such as
`house:ravenclaw`. Loading the catalogue generates no players or matches.

The browser matches the bundled rosters by exact name and looks up
selected teams, cached rosters and badges by ID. Imported teams without
a matching identity or custom image use a neutral winged ball shield. Saved roster files
stay unchanged.

### Badge artwork

All 237 countries and territories use the same shield frame and local flags from
[flag-icons 7.10.0](https://github.com/lipis/flag-icons)
under its [MIT license](web/assets/flags/LICENSE.txt). The four original
house illustrations live in `web/assets/houses/`. The simulator only
requests the badges it displays.

To refresh the bundled flags, download the
[flag-icons archive](https://registry.npmjs.org/flag-icons/-/flag-icons-7.10.0.tgz)
to `dist/` and run the following command from the project root.

```bash
python -m tools.import_flags dist/flag-icons-7.10.0.tgz
```

The importer matches territory names and saves each SVG under the project's
three-letter code. For example, the CSV uses `NFK` for the Northern Mariana
Islands, so `NFK.svg` contains the upstream `mp` flag. The normal build
uses the checked-in assets and needs no download.

## Running a tournament without the CLI

```python
from engine.tournaments import Tournament

cup = Tournament.world_cup(16, fifa_style=False)  # Cannon rules
first_match = cup.simulate_next()
cup.simulate_round()        # Finish the current group
cup.simulate_group_stage()  # Stop before the first knockout match
champion = cup.simulate_remaining()
```

Use `Tournament.house_cup()` for the four houses. In either format, inspect
`cup.stage`, `cup.current_round` and `cup.next_fixture` before advancing.
Once the stage is `"complete"`, there is no next fixture and `simulate_next()`
raises `RuntimeError`. Each round retains its completed matches in `results`.
Reading them or exporting a JSON-ready snapshot with `cup.to_dict()` does
not rerun any matches.

## Saving and Loading Teams

Teams can be saved to a JSON file for reuse:

1. Choose **Save teams to file** and provide a filename (e.g., `teams.json`).
2. Later, choose **Load teams from file** to restore them.

## License

This project is provided for educational purposes. No official affiliation with the Harry Potter franchise is intended.
