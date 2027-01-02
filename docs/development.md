# Development guide

[Quick start](../README.md) · [Player manual](manual.md) · [Engine reference](engine.md) · [Roadmap](roadmap.md)

Run commands from the repository root. The command-line interface
and the browser use the same Python engine. For the offline interface,
see [Command line](manual.md#command-line).

For the Version 2.2.0 refactor, see the [maintainability baseline and
review workflow](maintainability.md) and [phase checklist](roadmap.md).

[Local server](#run-locally) · [Project structure](#project-structure) ·
[Tests](#run-the-tests) · [Build the site](#package-the-browser-preview) ·
[Automated checks](#automated-release-checks) · [Publish](#publish-to-github-pages)

## Run locally

Install Python 3 and open a terminal in the repository root.
No extra packages are required. If your system uses `python3` or `py`, use
that command in place of `python` below.

Start a local web server with

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local preview](http://127.0.0.1:8000/web/) in a modern browser.
Press Ctrl+C in the terminal to stop the server when you're done.
The match runs in a background worker in your browser using the same
engine as the CLI. The worker loads Pyodide from `cdn.jsdelivr.net`.
The browser may cache the download, but offline startup isn't guaranteed.

For connection errors, see [Startup help](manual.md#startup-help).

## Project structure

- `engine/catalogue.py` – Built-in team identities and the shared country data reader.
- `engine/models.py` – Players, teams, role limits and random roster creation.
- `models.py` – Preserves the original player and team imports for existing callers.
- `cli/teams.py` – Handles team creation, player entry and roster display for CLI options 1–5. Match selection also uses its team list.
- `cli/team_files.py` – Handles file prompts and JSON for options 6 and 7. Existing callers can still import `save_teams` and `load_teams` from `main`.
- `engine/simulation.py` – `simulate_match_detailed()` runs a match silently and returns a `MatchResult`.
- `engine/match_clock.py` – Advances time and checks for a Snitch catch or weather break before each attack.
- `engine/attacks.py` – Resolves possession, referee interference, temporary boosts and regular shots.
- `engine/strategic_timeouts.py` – Schedules timeout checks, selects the caller and sets the break and boost durations.
- `engine/penalties.py` – Schedules penalty checks, chooses the shooting team and resolves each shot.
- `engine/match_state.py` – Prepares private rosters, tracks the clock, scores and statistics, and records each play.
- `engine/results.py` – Match results, statistics and ordered events for playback.
- `results.py` – Preserves the original imports for match results, events and statistics.
- `cli/matches.py` – `select_match_teams()` checks both rosters in the order entered. `simulate_match()` plays and reports a fresh match. `print_match_result(result)` displays an existing result without rerunning it.
- `simulation.py` – Preserves the original imports for existing callers.
- `engine/random_factors.py` – Match conditions that modify player skills and match flow.
- `random_factors.py` – Preserves the original imports for weather options and match conditions.
- `engine/tournaments.py` – Fixture simulation, recorded results, round progression and champions.
- `engine/schedule.py` – Round data, group schedules, knockout fixtures and match counts.
- `engine/draws.py` – World Cup regional allocations, population weights, full draws and replacements.
- `engine/standings.py` – Group tables, Standard and Canon points, catch statistics and tie-breaks.
- `engine/brackets.py` – World Cup qualification, knockout pairings and winners.
- `cli/tournaments.py` – Prompts for cup size and World Cup rules, steps through fixtures and displays tournament reports.
- `tournaments.py` – Preserves the original tournament imports.
- `world_population.csv` – Country data used to randomly select teams for large tournaments.
- `DenSKo.json` – Example JSON file containing two premade teams.
- `European-Clubs-16.json` – Team import with 16 fictional European clubs.
- `European-Clubs-Cup.json` – World Cup import with the same clubs at kickoff.
- `main.py` – Command-line interface that ties everything together.
- `web/` – Browser interface, playback controls, worker and Python bridge.
- `web/python/cup_playback.py` – Shared rules for watching, recording and replaying tournament fixtures.
- `web/js/identity.js` – Updates shared catalogue entries and maps team IDs to badges.
- `tools/build_web.py` – Builds the static site archive.
- `tools/check_web.py` – Runs the browser checks against the built archive.
- `tests/` – Python suite and browser test pages.
- `docs/` – Player manual, developer guides, screenshots and release notes.

## Run the tests

Run the Python suite from the repository root.

```bash
python -m unittest discover -v
```

The suite runs the packaged engine in isolation and checks all 64 ways
to watch or simulate six House Cup games. Each combination includes a save
and restore after game three and must match an uninterrupted cup with the
same random draws.
For World Cups, the suite compares all three sizes under both rulesets
against native Python. It restores checkpoints at kickoff, during groups,
during knockouts and after the final, then compares them with uninterrupted
play using the same random draws. An isolated process runs the packaged
engine for all six formats and compares every recorded event, condition
and statistic across 414 fixtures with native Python. The fixed seed is
for tests only.

### Browser tests

With the local server running from the repository root, open each test page
and look for **All checks passed**.

- [Playback tests](http://127.0.0.1:8000/tests/playback.html) check the clock,
  speeds, event order, filters and playback controls without downloading Pyodide.
- [Browser integration tests](http://127.0.0.1:8000/tests/browser.html) simulate
  startup failures and retry with the real worker. They deliberately send
  invalid requests to check recovery, so expected worker errors may appear
  in the console. Read the result on the test page. The suite covers team management,
  playback, keyboard focus and layouts from 320 to 1280 pixels wide. The
  team file checks create clubs, rename and remove teams, play, export and
  reload the embedded simulator. They import the unchanged file and play
  again. The test page simulates file dialogs and holds the export in memory.
  It leaves your own simulator tab and Downloads folder untouched. The
  House Cup checks switch between two paused matches, skip a fixture to
  full time and watch the final through to the champion announcement.
  They also finish a partial cup, replay all six fixtures and verify that
  starting over preserves My Teams and Exhibition. The tournament file
  checks reload the simulator, finish a mixed schedule with a watched final
  and reopen a completed cup with its original replays. They also check
  an entirely temporary cup, importing without links, reconnecting saved
  houses, lock release, invalid files, cancellation and replacement.
  A separate worker checks linked and temporary lineups, shared edits, badges
  and locks. It runs all six fixtures and checks the table, champion and
  recordings. It also saves a three-match checkpoint with a custom badge,
  restores it, finishes the remaining games and reopens the completed cup.
  The same worker runs all six World Cup formats, retrieves each final
  and verifies that the archived House Cup stays intact. It also checks
  redraws, linked country edits, imported badges and lineup locks. It saves
  a World Cup after the first semifinal, rejects an inconsistent file,
  restores the valid checkpoint and replays that semifinal. The
  browser exercises all six formats through the World Cup interface,
  checks the standings and bracket, and verifies keyboard focus at the
  ends of the group and knockout lists. The file controls also save and
  reload a 64-country Canon cup during knockouts, reopen the completed
  results and replay the archived final.
  Custom draw checks cover keyboard swaps, long club names on phones,
  clearing and filling groups, and lineup locks shared by both cups.
  They compare ratings and opponent order through the final and reload
  a mixed draw to check private imports, club name conflicts and re-export.

The integration page also replays the same six highlights at all five
speeds with **Follow device** and **Always reduce motion**. It checks each
score, cue and screen reader update, compares the full reports and restores
the original preference. If the device already reduces motion, both
settings keep the cues still.

Open the [badge gallery](http://127.0.0.1:8000/tests/badges.html) to inspect
the four house emblems, the custom team shield and every country badge.
The gallery checks that the browser can decode each image.

### Performance measurements

The **BENCH** lines measure two parts of the simulator.

- **Replay** adds up the time spent processing 60 clock ticks across the
  ten runs, including synchronous updates to the scoreboard, statistics
  and highlights. The test drives the clock directly. The measurement
  excludes timer waits and browser painting.
- **World Cup** measures each 64-country draw through the final in a
  running worker and reports the final summary size in UTF-8 bytes.
  Startup, screen rendering and exported recordings are outside this
  measurement.

See the [Phase 7 results](roadmap.md#commit-7-verification-and-performance)
for the browser comparison.

## Package the browser preview

Run this command from the repository root to build a ZIP for a static host.

```bash
python tools/build_web.py
```

Extract `dist/quidditch-cup.zip` and serve the entire extracted folder.
For a local check, run the [web server command](#run-locally) inside that folder
and open [the site root](http://127.0.0.1:8000/). It redirects to `./web/`
and also works when the site lives under a project subdirectory.

Keep the directory structure intact. The browser loads files listed in
`web/engine-files.json`, including Python modules outside `web/`. Keep
`.nojekyll` when using [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
so files such as `engine/__init__.py` are served unchanged. Building the
ZIP does not publish it. Visitors to a hosted copy don't need to install
Python. The only external runtime download is
[Pyodide v314.0.8](https://cdn.jsdelivr.net/pyodide/v314.0.8/full/).

The packager derives a shared version from the contents of the release.
Once the browser gets the updated HTML, it requests the matching scripts,
styles, artwork, engine and data, even if only a Python file changed.
Deploy the whole build together and allow the browser to recheck the HTML
on each visit. Rebuilding unchanged sources keeps the same version.

## Automated release checks

The [regression workflow](../.github/workflows/checks.yml) runs on pushes,
pull requests and manual runs. Ubuntu runs the Python suite, builds the
ZIP and tests it in Chrome and Firefox. Windows tests the same ZIP in
Edge. The `edge-input` artifact transfers the build between the two jobs
and expires after a day. Download `quidditch-cup.zip` for the verified
build. It is available for seven days after all three browsers pass.
The workflow has no deployment step.

To reproduce the browser checks locally, build the ZIP and run the
commands for whichever browsers you have installed. Use Python 3.11
or newer. No additional Python packages or browser drivers are needed.

```bash
python tools/build_web.py
python tools/check_web.py chrome
python tools/check_web.py edge
python tools/check_web.py firefox
```

The runner starts its own local server and a headless browser with a
temporary profile. It serves the extracted ZIP under `/project/` alongside
the test pages. The badge and integration checks need access to jsDelivr.
Use `--executable "path/to/browser"` for a custom browser location.
Rebuild the ZIP after changing simulator code or assets.

## Publish to GitHub Pages

Publishing is manual. Pushing a commit or merging a pull request runs
regression checks and leaves the public site unchanged.

1. Once [Publish simulator](../.github/workflows/pages.yml) is on the default
   branch, open **Settings → Pages** and set **Build and deployment → Source**
   to **GitHub Actions**. This is a [one-time setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow).
2. When you're ready to publish, open **Actions → Publish simulator**,
   select **Run workflow**, choose `main` and [start the run](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).
   Only `main` can deploy through this workflow.
3. Wait for the Python suite and all three browsers to pass. The workflow
   extracts that run's verified ZIP, checks the site files and sends them
   to the `github-pages` environment. If the environment requires approval,
   review the pending deployment.
4. Open the deployment URL in the run summary. Check that the root takes
   you to `web/`, two lineups appear and a match plays through full time.

## Publish a GitHub release

Tag the deployed commit and attach the verified `quidditch-cup.zip` from
that Pages run to the release. Keep this filename for every stable release.
The README uses [GitHub's latest release links](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases)
for both the notes and the download. After publishing, check that the
download matches the deployment artifact's SHA-256 checksum.
