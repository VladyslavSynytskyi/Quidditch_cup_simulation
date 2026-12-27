# Quidditch Cup Simulation

This project provides a simple command-line simulation of Quidditch matches and tournaments written in Python. You can create teams, manage players, run individual matches, or stage full tournaments with either Hogwarts houses or randomly selected countries.

## Features

- **Player and Team management** – Create teams manually or generate random ones.
- **Random match factors** – Weather, injuries, crowd support, referee bias, and more influence the outcome of matches.
- **Match simulation** – Play out a single match with detailed highlights and statistics.
- **Tournament formats** – Run a quick 4-team round robin for Hogwarts houses or a World Cup style event with 16/32/64 teams picked from `world_population.csv`.

## Getting Started

1. Install Python 3 (no external packages are required).
2. Clone this repository and open a terminal inside the project directory.
3. Run the CLI with:

```bash
python3 main.py
```

Follow the menu prompts to create teams, save/load them, simulate matches, or start tournaments.

### Browser preview

The browser preview runs Denmark vs South Korea with the same Python match
engine and `DenSKo.json` rosters as the CLI. From the repository root, run

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local preview](http://127.0.0.1:8000/web/) in a modern browser.
The worker downloads Pyodide from `cdn.jsdelivr.net` and loads the engine
and rosters from the project. Compare the starting lineups, then select
**Simulate match**. The clock, score, statistics and highlights update as
each recorded event plays. Choose 0.25×, 0.5×, 1×, 2× or 4×. The default
0.5× shows about one match minute per second. Long breaks are shortened.

New highlights appear at the bottom of the list. Use **Next highlight**
to jump to the next event matching the current filter. Pause first to step
through plays at your own pace. The score and statistics include every
play, even those hidden by a filter. **Skip to end** opens the final report.

Open **Conditions** to see how weather, injuries and other
factors affected the match, or **Lineups** to review base skills.
At full time, **Replay** shows the same match again without rerunning the
engine. **Rematch** generates a new match with the same teams. Only the
latest match is kept in memory, and refreshing the page clears it.

If the download fails, check your connection and select **Try again**.
Press Ctrl+C in the terminal to stop the server.

To check the playback controls without downloading Pyodide, open the
[playback tests](http://127.0.0.1:8000/tests/playback.html) on the same server.

### Example

To simulate a Hogwarts House Cup:

1. Choose **Play a tournament** from the menu.
2. Enter `4` when asked for the number of teams.
3. Watch the simulated matches and view the standings.

## Project Structure

- `models.py` – Definitions of `Player` and `Team` with helper functions for random creation.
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
