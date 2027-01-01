# Engine reference

[Development guide](development.md) · [Player manual](manual.md) · [Quick start](../README.md)

The CLI calls Python directly. The browser sends commands to a worker
that runs the same engine through Pyodide. See the [Python bridge](../web/python/bridge.py)
and [worker](../web/js/worker.js) for the interface between them.

- [Engine dependencies](#engine-dependencies)
- [Team catalogue](#team-catalogue) and [badge artwork](#badge-artwork)
- [Run a tournament in Python](#running-a-tournament-without-the-cli)
- [World Cup commands](#world-cup-commands-in-the-browser-worker)
- [World Cup files](#world-cup-checkpoints-in-the-browser-worker) and [House Cup files](#house-cup-checkpoints-in-the-browser-worker)

## Engine dependencies

The [engine](../engine/) uses the Python standard library. To run it
outside this checkout, copy the `engine/` directory and place
[`world_population.csv`](../world_population.csv) beside it. The team
catalogue and automatic World Cup draw read that file relative to the
package. See the [standalone tournament example](#running-a-tournament-without-the-cli).

Import from `engine.models` for rosters, `engine.simulation` for matches
and `engine.tournaments` for cups. Match conditions live in
`engine.random_factors`. Both interfaces read the same `engine.results`
objects. The CLI handles terminal output and the browser bridge handles
worker commands and save files.

The root Python modules preserve older imports. In particular,
`simulation` and `tournaments` also load interactive CLI functions.
Keep imports inside the engine within the package or standard library.
When adding an engine module used in the browser, include it in the
[worker manifest](../web/engine-files.json) and run the
[boundary tests](maintainability.md#engine-boundary-tests).

## Team catalogue

`engine.catalogue.load_catalogue()` lists the four houses and the countries
and territories in `world_population.csv`. Each entry has an ID, a display
name, a kind and, for countries, a continent. Country IDs use the CSV's
three-letter codes, such as `country:DNK`. Houses use IDs such as
`house:ravenclaw`. Loading the catalogue generates no players or matches.

The browser matches names after trimming whitespace, normalizing Unicode
and converting to lowercase. A matching country or house keeps its built-in
ID. Custom teams default to a neutral winged ball shield. Choosing a badge
does not change the team's ID or category.

### Draw weights

The [World Cup draw](../engine/draws.py) uses the `Population` column in
[`world_population.csv`](../world_population.csv). New estimates can change
a seeded draw. Saved tournaments keep their original groups and results.

`draw_world_cup(num_teams)` returns team names in group order before lineup
generation. The draw rounds each regional allocation and assigns the
remaining places to Europe. Within each region it retries duplicate
countries, keeps the first pick of each and shuffles the full field once.

`draw_replacements(size, count, retained, excluded=())` returns names for
vacant slots. Both lists block countries from being drawn. Only retained
countries occupy regional places. For example, when replacing
one group, retain the other groups and exclude all original teams. A
manual group can exceed a regional allocation. The draw leaves those
teams in place and samples from regions with open places. Each pick
removes the country and its weight from the pool.

To reproduce the weights from [Natural Earth](legal.md#population-estimates),
use the following tables from version 5.1.2.

1. Match each team code to `ISO_A3_EH` in
   [Countries](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/10m_cultural/ne_10m_admin_0_countries.dbf).
   For Australia, Brazil and Kazakhstan use the row whose `ADM0_A3` also
   matches. The simulator's historical `NFK` ID maps to `MNP` for the
   Northern Mariana Islands.
2. Use `GU_A3` in [Map Units](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/10m_cultural/ne_10m_admin_0_map_units.dbf)
   for `ENG`, `SCT`, `WLS`, `NIR`, `GUF`, `GLP`, `MTQ`, `MYT`, `REU` and
   `TKL`. Use `FXX` for France so its overseas teams have separate weights.
3. Round `POP_EST` to the nearest integer and copy `POP_YEAR` into
   `Estimate year`. Keep team IDs, order, display names and regions stable.

### Badge artwork

All 237 countries and territories use the same shield frame and local flags from
[flag-icons 7.10.0](https://github.com/lipis/flag-icons)
under its [MIT license](../web/assets/flags/LICENSE.txt). The ZIP includes
the license alongside the flags. The four original house illustrations
live in `web/assets/houses/`. The simulator only requests the badges it displays.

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

cup = Tournament.world_cup(16, fifa_style=False)  # Canon rules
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

### Fixture progression

The [schedule](../engine/schedule.py) lists all groups at kickoff and adds
one knockout round at a time. `cup.total_fixtures` includes future rounds.
The House Cup has six fixtures. A World Cup adds one knockout match for
each qualifier except the eventual champion.

For playback, call `result = cup.generate_next_result()` once and keep
the result until full time. This consumes the match's random draws while
leaving the fixture, standings and bracket untouched. Then call
`cup.record_result(result)` to advance. The engine rejects an out-of-order
pairing or a result submitted after the final. For immediate play,
`cup.simulate_next()` performs both steps.

Simulation and saved cup validation read `cup.next_fixture_time_limit`.
It returns 240 minutes during Canon group play and `None` otherwise.
The separate `cup.group_time_limit` describes the group rules throughout
the cup, including after the final.

### Group standings

Each group stores its table in draw order. Use `ranked_names(group.standings)`
from [`engine.standings`](../engine/standings.py) to read the current order.
The same module provides `init_results_table(names, fifa_style)` and
`update_standings(table, result, fifa_style)` to reconstruct a table from
completed results. A live tournament updates its own table when it records
each result.

| Rules | Win | Draw | Tie-breaks after standings points, in order |
| --- | --- | --- | --- |
| Standard (`fifa_style=True`) | 1 | 0.5 | Score difference, points scored |
| Canon (`fifa_style=False`) | 2 plus margin bonus | 1 | Most catches, least total catching time, score difference, points scored |

A loss earns zero points. Canon counts a catch even in a loss. Only the
highest eligible bonus applies. Winning by more than 50, 100 or 150 adds
1, 3 or 5 points respectively. At exactly 150 the winner earns 5 points
in total. Teams level on every criterion keep their draw order.

### World Cup brackets

[`engine.brackets`](../engine/brackets.py) builds the opening fixtures
from the final group tables in draw order. A four-team House Cup ends
with the group winner and skips this step.

- **Standard** advances two teams per group. The winner of Group 1 plays
  the runner-up of Group 2. The reverse pairing goes in the opposite
  half of the bracket. The same pattern repeats for each adjacent pair
  of groups.
- **Canon** advances one team per group. Rank the winners together using
  the [group tie-breaks](#group-standings), keeping group order for exact
  ties. With eight qualifiers the fixtures are 1 vs 8, 4 vs 5, 2 vs 7
  and 3 vs 6 in that order.

The higher score wins a knockout match. The Snitch catcher advances
on a tie. Winners of adjacent fixtures meet next, without reseeding.

### World Cup commands in the browser worker

The World Cup screen requests a draft with `type: "world-cup"`,
`action: "setup"`, a `size` of
16, 32 or 64, `rules` set to `"fifa"` or `"canon"` and a lineup `mode`.
Standard rules retain the original `"fifa"` identifier for saved cups.
The response lists groups of four country IDs and lineups in draw order.
Normal play uses fresh randomness for the weighted draw, skills and games.

Both modes start with private teams. In `"temporary"` mode, edits stay
within this cup. In `"mine"` mode, choose saved teams individually after
the draw or save a generated lineup. Linked edits immediately update My
Teams and any matching Exhibition side. Cancelling or redrawing drops
private edits and keeps changes already saved to My Teams.

| Draft action | Behaviour |
| --- | --- |
| `status` | Refresh linked players and badges. A deleted or renamed link needs a new choice before kickoff. |
| `update-draw` | Send all `groups` with four positions each. Use a country, house or saved club ID or `null` for each position. Keep the original group count and use each team name only once. |
| `randomise-group` | Send a one-based `group` number. Include `confirmed: true` if it has any teams. Draw four countries absent from the current draw. |
| `fill-empty` | Draw countries only for vacant positions across all groups. A full draw stays unchanged and consumes no randomness. |
| `choose` | Send a country or house's `id` and `source`. Use `"linked"` for its saved team or `"private"` for a fresh lineup. |
| `edit` | Send `id`, seven `players` and a `badge` (bundled ID, PNG or null). Use `save: true` to save a private team. Replacing an existing lineup requires its ID as `replaceId`. |
| `redraw` | Send `confirmed: true` to draw new groups under the same settings. Use the new `cupId` from the response. |
| `start` | Require every position and lineup to be filled. Freeze the draw and lock its linked teams until the final or abandonment. |
| `discard` | Close the draft. House Cup and Exhibition locks stay in effect. |

Use the latest `cupId` on draft commands. Changing any position returns
a new ID. To swap two teams, exchange their IDs in
`groups` and submit both changes together. The worker validates the whole
draw before changing any lineup. Teams that move keep their players,
badges and saved links. Removing a team releases its link and discards any
private edits. A newly added country or house starts with a private lineup
unless its ID is in the optional `linkedIds` array. Custom clubs require a
link. Removing a club from My Teams leaves an empty position in the draft.

Links require `"mine"` mode and a newly added saved team that is outside
an active Exhibition match. An invalid link rejects the entire change.
Each cup tracks its own links and locks. Two cups can share a saved house.
Once either starts, the lineup stays read-only until the last lock clears.

Only `groups` includes empty positions. The `lineups` array lists occupied
positions in draw order. Match lineups to positions by ID.

For partial draws, the engine subtracts retained countries from each
continent's usual allocation. It samples the remaining places without
replacement and draws unused countries by population within each region.
If a manual draw already exceeds a region's target, all chosen teams stay.
New countries start with private lineups in both modes.

To skip the draft entirely,
send `start` with `size` and `rules` and omit `cupId`. This quick simulation
uses temporary teams with the CLI's numbered player labels.

Use the returned `cupId` for subsequent requests. To advance, also send
the current `nextFixture.fixtureNumber`. Fixture numbers start at 1 and
continue across groups and knockout rounds.

| Action | Behaviour |
| --- | --- |
| `status` | Read the schedule, scores, ranked tables, confirmed qualifiers, knockout winners and current progress. |
| `watch-next` | Generate the next recording and hold its result until full time. |
| `finish-watched` | Record the pending match once using its original fixture number. |
| `replay` | Open a completed recording by fixture number without drawing any new random values. |
| `end-replay` | Close the matching replay, including when leaving early. |
| `simulate-next` | Play one match. |
| `simulate-round` | Finish the current group or knockout round. |
| `simulate-groups` | Finish the group stage and stop before the first knockout game. |
| `finish-cup` | Play through the final with `confirmed: true`. |
| `lineups` | Read the original players, badges, catalogue IDs and lineup sources frozen at kickoff. |
| `recording` | Fetch a completed game's full report by `fixtureNumber` without playing it again. |
| `export` | Return a World Cup `snapshot` at kickoff, between matches or after the final. |
| `preview` | Validate a `snapshot` and return the draw, progress, lineups and available My Teams choices without changing the session. |
| `restore` | Validate again and open the saved World Cup with a new ID. To replace a draft or cup, include its current `cupId` and `confirmed: true`. |
| `discard` | Close the World Cup. An unfinished cup requires `confirmed: true`. |

During playback, the worker accepts only `status`, `lineups` and the
matching `finish-watched` or `end-replay` command.

### World Cup checkpoints in the browser worker

World Cup files use `type: "quidditch-tournament"` and `format: "world-cup"`.
Automatic draws retain `version: 1` and the continent allocation check.
Manually edited draws use `version: 2` and `draw: "custom"`. These draws
allow any continent distribution, houses and linked clubs. A full automatic
redraw resets the format to version 1. Club IDs are local to each session.
The worker matches clubs by normalized name, keeps the file IDs in the
frozen draw and locks the corresponding local IDs when selected.
Club names must be distinct after trimming, Unicode NFC normalization
and lowercasing. Built-in names require their country or house IDs.
Custom club IDs use `custom:` followed by a positive decimal integer.
The file records the club's original `"linked"` source and `"mine"` mode
even when a later import leaves it private.

The file records the size, rules, original lineup
mode, players and badges. The order of `lineups` gives the draw, with four
teams per group. The `results` array holds completed recordings in
fixture order. Session IDs, locks and random generator state stay out of
the file.

The worker checks the team IDs and lineups, validates each
recording, then rebuilds the group tables, qualifiers, knockout fixtures
and champion. A mismatch with the saved progress returns `fileError` on
preview or restore and leaves the current cup and My Teams unchanged.
Reopening the same checkpoint restores the same completed matches.
Unplayed fixtures use fresh randomness.

Both cup formats use file IDs as keys in the preview's `linkOptions` and
`localIds` maps. The latter resolves each team to its current catalogue ID
or `null` for a new club. Send choices in the optional `links` object using
the file IDs. Restore checks those choices against the current collection
again. Its `selectedIds` refer to the file, while `lockedIds` refer to the
local catalogue. Omitted teams stay private. Opening a completed
tournament adds no locks.

### House Cup checkpoints in the browser worker

The browser file controls use version 1 of the `quidditch-tournament`
JSON format. The worker handles these commands through `HouseCupSession`.

| Cup action | Behaviour |
| --- | --- |
| `export` | Returns a `snapshot` after kickoff, between fixtures or after the final. Finish the current match or leave its replay first. |
| `preview` | Validates the snapshot and returns the houses, table, schedule, next fixture or champion, and available team links without changing the session. |
| `restore` | Validates again and opens the saved cup under a new ID. Replacing an open cup requires its current ID and explicit confirmation. |

The file includes the rules, house order, lineup sources, players, badges
and complete match recordings. The worker checks the event sequence,
scores and statistics and rebuilds the standings from completed games.
Loading and replaying leave the random generator untouched. Future games
use fresh randomness.

The optional `links` object maps selected house IDs to the choices offered
in the preview. Use `link` for an identical saved team, `save` for a missing
one or `replace` to explicitly overwrite a different unlocked lineup.
Omitted houses stay private. The snapshot preserves the original setup
mode and lineup sources. Each import makes fresh choices for My Teams.
