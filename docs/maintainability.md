# Version 2.2.0 maintainability baseline

[Phase checklist](roadmap.md) · [Test instructions](development.md#run-the-tests) · [Engine reference](engine.md)

The reference release is [v2.1.1](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/tree/v2.1.1)
(`2028022`). Work proceeds on `refactor/maintainability`. A successful
change makes a rule easier to understand, test or change while keeping
the simulator's observable behaviour intact. If a score improves but a
match, saved file or user interaction changes unexpectedly, investigate
the difference before continuing.

## Starting test run

On 1 January 2027, Python 3.11.9 on Windows passed all 127 tests at
`2028022`. Chrome, Firefox and Edge each passed 779 integration checks
and 25 playback checks and loaded all 242 badges from the same local ZIP.
These counts describe the starting run. When adding tests, compare the
behaviours covered as well as the number of checks.

Run these commands from the repository root to repeat the checks. See
the [browser prerequisites](development.md#automated-release-checks).

```bash
python -m unittest discover
python tools/build_web.py
python tools/check_web.py chrome
python tools/check_web.py firefox
python tools/check_web.py edge
```

## One commit at a time

1. Pick one responsibility from the [current phase](roadmap.md). Describe
   the behaviour at risk and identify the tests that would catch a change.
   Add a missing regression test against the old implementation first.
2. Make one reviewable change. Keep public entry points stable. Update
   callers, packaging and documentation together when a module moves.
   Keep feature changes and intentional rule changes separate.
3. Run the focused tests and the Python suite for code changes. Rebuild
   the ZIP and exercise the affected browser flows whenever shipped files
   change, including shared Python. Use the same ZIP in all three browsers
   at phase boundaries and before release.
4. Review the diff, run `git diff --check` and update the roadmap as work
   lands. Record the checks run and any gaps. Review the result before
   starting the next commit. If a check fails, reproduce it and keep the
   previous expectations until the difference is understood.
5. At each phase boundary, compare the affected findings with the
   [measurement baseline](#measurement-baseline). Record any trade-offs.
   Finish with a reviewed pull request, green checks and a versioned squash
   commit on `main`. [Deployment and publication](development.md#publish-to-github-pages)
   remain separate release steps.

## Behaviour to preserve

| Area | Evidence to compare with v2.1.1 |
| --- | --- |
| Matches | Same inputs and random state produce the same ordered events, minutes, scores, commentary, conditions, statistics, duration and final random state. Original rosters stay unchanged. |
| Randomness | Normal play and rematches use fresh draws. Replaying a recording consumes no randomness. Fixed seeds belong only in tests. |
| Tournaments | Compare House Cup and 16-, 32- and 64-team World Cups under Standard and Canon rules. Check fixture order, custom draws, ties, qualification, brackets, records and champions. |
| Teams and files | Preserve role defaults, weighted ratings, badges, shared edits, private rosters, locks and selective imports. Reopen older files and compare progress and recordings after export and restore. Invalid imports leave the session intact. |
| Interfaces | Keep CLI imports, commands and output compatible. Check browser playback, filters, keyboard focus, narrow layouts, announcements, reduced motion and confirmation preferences, including when storage is blocked. |
| Packaging | Start the extracted ZIP without the checkout, under a project subdirectory. Verify the worker loads the [engine manifest](../web/engine-files.json), data and badges. Keep the existing setup requirements. |

### CLI menu reference

[`main.py`](../main.py) uses the same ordered `_MENU` mapping to print
options 1–9 and dispatch them. Each command receives the current teams.
Returning `None` keeps the collection in place. A returned dictionary
becomes the active collection, even when empty. Option 0 exits the loop.

The [menu tests](../tests/test_cli_menu.py) feed complete sessions to
`main.main()` through standard input. They check the prompts and output
through exit, including recovery from invalid choices. Temporary files
exercise both random team creation paths and replacement of the active
collection after a successful load. Random state checks protect the next
draw after manual or rejected player entries.

The [team commands](../cli/teams.py) use the active collection owned by
`main()`. Options 1 and 5 share random roster creation. Both check for
duplicates before drawing skills. Option 2 asks the engine for open
roles before prompting for a name or skill. A rejected entry leaves
the slot and its default player number available.

The menu tests intercept match and tournament calls to check selection
order, validation messages and random state. A four-team cup skips the
rules prompt. At each World Cup size, `standard` and `fifa` select Standard
rules and `canon` selects Canon. The [match tests](../tests/test_cli_matches.py)
also play a real seeded fixture from the bundled team file. Run the
focused suite from the repository root.

```bash
python -m unittest tests.test_cli_menu tests.test_cli_matches tests.test_teams tests.test_tournaments
```

**Intentional change from v2.1.1.** Option 7 used to discard unsaved
teams on a blank or missing filename. It now passes the active collection
to [`load_teams(current=teams)`](../cli/team_files.py). A blank filename,
read error or invalid team record returns that same collection. Calling
`main.load_teams()` without arguments still returns `{}` on failure.
The loader builds a replacement separately, accepts unfinished rosters
and rejects a file if the engine skips a player. A valid `[]` replaces
the collection with an empty one.

### Match reference

The existing [match tests](../tests/test_simulation.py) verify selected
events and scores. The [package tests](../tests/test_web_package.py)
compare packaged and native Python. Both copies could inherit the same
regression. The [release reference](../tests/fixtures/v2.1.1/matches.json)
keeps the original inputs and complete match reports from `v2.1.1`.

Run `python -m unittest -v tests.test_match_baseline` to compare the
current engine with the committed reference. This works without Git
history, including in a shallow CI checkout.

Each case uses [DenSKo.json](../DenSKo.json) and plays twice without
reseeding between games. The six pairs cover 484 events across all five
weather conditions. Each game checks the input rosters and a SHA-256
fingerprint of the full random generator state as well as the report.

| Seed | Time limit | What to look for |
| --- | --- | --- |
| 1 | None | Scored penalty and subsequent strategic timeouts |
| 4 | None | Referee bias, a weather break and both penalty outcomes |
| 7 | None | Saved penalties and temporary skill boosts |
| 42 | None and 30 minutes | The same start can lead to a catch or a timed finish |
| 84 | 30 minutes | Windy and Foggy games, with catches before and at the limit |

For a mismatch, use the seed, time limit and field path in the failure
message. For example, `game 2.events[2].description` is the third event
of the rematch. A state mismatch with an identical report can indicate an
extra random draw that affects a future match.

### Match decision order

Phase 3 keeps `simulate_match_detailed(team1, team2, time_limit=None)`
as the entry point. Keep the sequence visible in its match loop. Advance
the clock, check the limit, try the Snitch, consider a weather break,
resolve the attack, check for a strategic timeout and then check for a
penalty. An early finish skips the remaining decisions and random draws.

Each call creates a fresh [`MatchState`](../engine/match_state.py).
Preparation copies both rosters, applies match conditions once and
adds each player's skill changes before limiting the total to 1–10.
The match loop decides outcomes. The state records regular and penalty
statistics separately and saves the score after each play in fixture
order. Returning a `MatchResult` ends that state's lifetime. A rematch
starts with new statistics and a new event list.

The [match clock](../engine/match_clock.py) allows play exactly at the
time limit. A weather break must leave time for play to resume. Checking
the schedule before drawing for a break keeps the next attack's random
draws intact. Only a successful catch roll triggers the draw to choose
the Seeker.

The [attack rules](../engine/attacks.py) calculate both teams' boosts
once per attack, including the first and last attacks of each boost.
Any penalty on that attack uses the same values, even if a timeout
intervenes. Referee bias gets a chance to change possession only when
the favored team is defending. The original attack and defense helpers
remain available through `engine.simulation` and `simulation`.

The [strategic timeout schedule](../engine/strategic_timeouts.py) draws
its first check after the initial penalty check is scheduled, even in
timed matches. Timed matches skip all subsequent strategic timeout logic.
In an untimed match, each check has a 20% chance of a timeout and
schedules the next check 10–20 attacks later. Only a successful timeout
doubles the maximum break length, starting at 15 minutes and capped at 600.

The trailing team calls 75% of the time when scores differ. A tie gives
each team an equal chance. The caller gains two skill points and its
opponent gains one for 5–10 attacks each, with separate duration draws.
The next check comes after both boosts have been used for the last
eligible attack, so only the most recent pair needs to be stored.

The [penalty schedule](../engine/penalties.py) draws its first check
before the timeout schedule is created. During play the timeout check
comes first. Each penalty check has a 20% chance of awarding a shot
and schedules the next check 1–10 attacks later, even if no shot occurs.
A neutral referee gives both teams equal chances. A biased referee
awards 75% of penalties to the favored team.

The strongest Chaser takes the shot. Rank the Chasers before capping
boosted skills at 10 so the cap cannot change the recorded shooter.
Draw from 1 through the sum of the capped Chaser and Keeper skills.
A roll equal to or below the Chaser's skill scores.

The [match tests](../tests/test_simulation.py) use these examples from
`v2.1.1` with the bundled Denmark and South Korea rosters, except for
seed 30, which generates Home and Away in that order after seeding.

| Seed | Decision | Expected behaviour |
| --- | --- | --- |
| 9 | Clock advances from minute 1 to 3 | Denmark catches the Snitch with a three-minute limit. A two-minute limit ends play before the catch. |
| 37 | A 14-minute water break would end at minute 55 | A 55-minute limit excludes the break. With a 56-minute limit, the break and a save occur at minute 55. |
| 318 | A water break is due for consideration after 16 attacks | Denmark catches the Snitch at minute 45 before the break check. |
| 105 | A 42-minute rain delay interrupts play | The delay and the next save are recorded in that order at minute 205. |
| 16 | Attack minus defense equals the scoring threshold | South Korea saves at minute 13. |
| 7 | A penalty follows a regular goal during a boost | South Korea saves Denmark's penalty at minute 50. |
| 6 | The penalty roll equals the Chaser's skill | South Korea scores at minute 285, bringing the score to 170–160. |
| 30 | A boost brings two Home Chasers to the skill cap | Chaser 3 takes the penalty at minute 590. Away's Keeper 1 saves it. |
| 12 | South Korea calls a timeout at minute 447 | Its boost still applies on the sixth attack, a save at minute 461. |
| 12 | South Korea calls a timeout before Denmark takes a penalty at minute 497 | The penalty is saved. The new boosts start on the next attack. |
| 8 | The teams are tied 50–50 when the first timeout starts | Denmark calls it. Play resumes at minute 76. |
| 70 | The maximum break length has reached 600 minutes | The eighth timeout lasts 21 minutes. Removing the cap changes it to 1,327 minutes. |

Run these checks together with the complete match and tournament comparisons
after each extraction. A change to draw order can affect a later game even
when the immediate score agrees.

```bash
python -m unittest tests.test_simulation tests.test_match_baseline tests.test_tournament_baseline
```

### Cup reference

Run `python -m unittest -v tests.test_tournament_baseline` to compare
the current simulator with eight uninterrupted cups from `v2.1.1`.
The [reference ZIP](../tests/fixtures/v2.1.1/tournaments.zip) contains
451 recordings with 37,888 events, including eight tied games.

| Cup | Saves compared |
| --- | --- |
| House Cup | Kickoff, after each of the first three fixtures and at full time |
| Automatic 16-, 32- and 64-team World Cups, Standard and Canon | Kickoff, first match, end of groups, first knockout and final |
| Custom draw using the [European clubs](../European-Clubs-16.json) and [kickoff file](../European-Clubs-Cup.json) | Same five World Cup saves, starting with all 16 clubs linked |

The [tests](../tests/test_tournament_baseline.py) watch individual
fixtures and simulate the remaining groups and finals. At each checkpoint
they compare the full export, open the release save in a new cup session
and compare the export again. After any completed fixture they also replay
the latest recording and check that progress and random state stay intact.
The next step continues from the restored cup.

Each run uses seed 49 once, before cup setup. The tests keep the same
Python random generator running across restores. A save preserves past
results and the next fixture. It does not fix the outcome of future games.

### Tournament rules

Phase 4 keeps `Tournament` responsible for playing and recording fixtures
in order. Preserve existing imports from `engine.tournaments` and the
root `tournaments` module while separating draws, standings and brackets.
The CLI, live browser sessions and file readers must agree on rankings
and winners. Reuse the same rule functions when rebuilding saved cups.

Run the [rule tests](../tests/test_tournament_rules.py) alongside the
release comparisons. They cover cases that can be hard to spot in a
completed cup.

| Case | Expected behaviour in `v2.1.1` |
| --- | --- |
| Replace Group 1 immediately after a 16-team draw with seed 49 | Brazil, Iran, Argentina and the United States enter in that order. Exclude all original teams. The test also checks the random state before any lineups are generated. |
| Request 17 replacements for 16 places | Reject the draw without consuming randomness. |
| Lose 160–150 after catching the Snitch in minute 73 under Canon rules | The losing side receives no standings points but records one catch and 73 minutes. |
| Win away by 50, 60, 100, 110, 150 or 160 | Canon awards 2, 3, 3, 5, 5 or 7 points respectively. Standard awards 1 each time. |
| Three teams tie on 4 Canon points | Two catches in 140 minutes beat two in 180. Both rank above a single catch in 40 minutes despite smaller score differences. |
| Tie on Standard points and score difference | The team that scored more ranks higher. Equal totals preserve draw order. |
| Tie every group match and finish level on all criteria | Standard crosses adjacent groups. Canon seeds the group winners in draw order. The first knockout round starts empty. |
| Four Canon group winners tie on points and catches | Shorter total catching time ranks higher. Equal times and scoring records preserve group order. |
| Two tied quarterfinals and two where the Snitch catcher loses | The four winners advance in fixture order. The first two meet in one semifinal and the last two meet in the other. |
| Submit the second fixture before the first | Reject the result without changing the table, schedule or random state. The first fixture can still be recorded. |

The [draw functions](engine.md#draw-weights) live in `engine.draws`.
The browser uses them directly for group setup and for validating
regional allocations in automatic cup saves. `engine.tournaments`
re-exports all five public functions for existing callers.

The draw tests also check allocation order at all three sizes. A small
custom CSV exercises missing regions, invalid weights and repeated picks.
With seed 0, West comes up three times before East. Removing West after
the first pick would change the later draws and the random state.

The CLI, tournament engine and browser all use [the same standings
rules](engine.md#group-standings). The browser reconstructs each group's
previous ranks by applying all but its latest result to a fresh table.
This keeps the live standings intact after a restore. The original
`engine.tournaments` imports still resolve to the same functions.

The [bracket rules](engine.md#world-cup-brackets) determine how many
teams advance and which team wins a knockout. The CLI and browser read
these rules directly from `engine.brackets`. The browser shows qualifiers
only after the group's last result is recorded. The tournament schedules
the opening knockout round once all groups are complete.

The [fixture progression tests](../tests/test_tournament_rules.py) check
the home and away order for all six matches per group. In a 16-team
Canon cup they defer fixtures 6, 24, 26 and 27 through playback. Only
recording the result may start Group 2, the semifinals, the final or
the completed state. Repeating that submission must leave the entire
snapshot and random state unchanged.

```bash
python -m unittest tests.test_tournament_rules tests.test_tournament_engine tests.test_tournaments
python -m unittest tests.test_match_baseline tests.test_tournament_baseline
```

The [Phase 4 review](#phase-4-tournament-review) traces the original
five callers to the modules that now implement each rule.

### Verifying the references

With Python 3.11 and the local `v2.1.1` tag, run
`python -I -B tests/release_reference.py`. The [capture script](../tests/release_reference.py)
loads the simulator and example files from an isolated Git archive.
If a reference differs, it writes a candidate to `dist/matches-v2.1.1.json`
or `dist/tournaments-v2.1.1.zip` for review. The committed files stay intact.
Regular tests only need the checked-in references.

To inspect a cup, open its JSON file inside the ZIP. Each checkpoint
stores the exported fields under `snapshot`. Add the cup's `lineups` and
the first `played` entries of `results` to reconstruct the complete save.
Storing each recording once keeps the archive small. The ZIP is test data
and stays outside the browser package.

### Engine boundary tests

Run the focused checks with Python 3.11 before and after each module move.

```bash
python -m unittest -v tests.test_engine_boundaries tests.test_web_package
```

The [boundary tests](../tests/test_engine_boundaries.py) check the
[engine dependencies](engine.md#engine-dependencies) in three ways.

1. Inspect Python import statements, including those inside functions.
   The engine can import its own modules and the standard library.
2. Load all engine modules in a clean interpreter with the checkout
   available. Play one fixture and check that the CLI, browser and root
   compatibility modules stayed unloaded.
3. Copy only the engine Python sources and `world_population.csv` into a
   temporary directory. Finish a House Cup and a 16-team Standard World
   Cup there. Check their stages, fixture counts and champions.

Separate compatibility checks verify that the five legacy modules
re-export the original objects and that the engine returns the same
player, team and report types existing callers use.

The [package tests](../tests/test_web_package.py) start both cup sessions
and play an exhibition using only the files in the
[worker manifest](../web/engine-files.json), extracted from a fresh ZIP.
This runs under native Python.
The [browser checks](development.md#automated-release-checks) exercise Pyodide.

## Measurement baseline

The 1 January 2027 Sigrid snapshot used the 2026 model and measured
8,986 production lines. The test-to-production code ratio was 70%.
That ratio measures code volume. It does not measure test coverage.
These figures come from the supplied overview, four findings exports
and engine detail views. The original reports stay outside the repository.

| Measure | System | Engine | Improvement goal |
| --- | ---: | ---: | --- |
| Maintainability | 3.2 | 1.2 | System ≥ 4.0, engine ≥ 3.5 |
| Unit complexity | 1.9 | 1.1 | System ≥ 4.0 |
| Unit size | 2.9 | 1.9 | System ≥ 4.0 |
| Unit interfacing | 3.0 | 1.1 | Keep contracts clear |
| Module coupling | 3.9 | 0.6 | Engine ≥ 3.5 |
| Component independence | 3.6 | 0.5 | Engine ≥ 3.0 |
| Component entanglement | 2.4 | — | System ≥ 4.0, zero component cycles |
| Duplication | 5.3 | 5.5 | Preserve shared rules |

The goals guide review. Reassess them after each scan. A dash means
the supplied view did not give a separate engine rating.

| Export | High | Medium | Low | Total |
| --- | ---: | ---: | ---: | ---: |
| Unit complexity | 15 | 42 | 68 | 125 |
| Unit size | 10 | 28 | 88 | 126 |
| Unit interfacing | 0 | 2 | 43 | 45 |
| Component entanglement | 0 | 1 | 2 | 3 |

Grouping the first three exports by file location and unit name gives
173 units. Taking the highest severity per unit gives 15 high, 52 medium
and 106 low. All ten high-size findings also have high complexity.
Aim to retire all 15 high-complexity and ten high-size findings. Check
for newly introduced findings when functions move or change names.

### High-complexity units

Paths and names below refer to the release tag. McCabe and LOC are the
reported values. The rows are grouped by the phase that addresses them.

| Phase | File | Unit | McCabe | LOC |
| ---: | --- | --- | ---: | ---: |
| 3 | `engine/simulation.py` | `simulate_match_detailed` | 55 | 190 |
| 5 | `main.py` | `main` | 42 | 126 |
| 6 | `web/python/world_cup.py` | `WorldCupSession._command` | 51 | 98 |
| 6 | `web/python/tournament_file.py` | `_recording` | 45 | 60 |
| 6 | `web/python/house_cup.py` | `HouseCupSession._command` | 37 | 72 |
| 6 | `web/python/bridge.py` | `MatchSetup.save_lineup` | 26 | 36 |
| 7 | `web/js/app.js` | `start.active.onmessage` | 50 | 111 |
| 7 | `web/js/world-cup.js` | `createWorldCupView.accept` | 46 | 64 |
| 7 | `web/js/lineup.js` | `submitLineup` | 39 | 66 |
| 7 | `web/js/team-files.js` | `createTeamFiles` | 33 | 89 |
| 7 | `web/js/team-files.js` | `updateSelection` | 28 | 45 |
| 7 | `web/js/world-cup.js` | `createWorldCupView.setTeams` | 27 | 52 |
| 7 | `web/js/lineup.js` | `createLineupEditor` | 27 | 102 |
| 7 | `web/js/worker.js` | `onmessage` | 26 | 78 |
| 7 | `web/js/world-cup.js` | `renderProgress` | 26 | 48 |

### Phase 3 match review

The [match loop](../engine/simulation.py) still takes the same three
arguments. Its two decisions are whether the clock allows another play
and whether the Snitch ends the match. The remaining rules run in the
[order described above](#match-decision-order).

| Local measure | `v2.1.1` | `d0981d0` |
| --- | ---: | ---: |
| Lines in `simulate_match_detailed` | 190 | 16 |
| Complexity of `simulate_match_detailed` | 55 | 3 |
| Highest complexity in the match modules | 55 | 7 |
| Total lines across the match modules | 206 | 266 |

These are local Python 3.11 measurements. The original loop counts agree
with the January report. The [follow-up ratings](#phase-4-sigrid-comparison)
cover the engine as a whole.

To repeat the comparison, inspect `engine/simulation.py` at both revisions.
At `d0981d0` also include `match_state.py`, `match_clock.py`, `attacks.py`,
`strategic_timeouts.py` and `penalties.py` under `engine/`. Count physical
lines excluding blank lines, comment-only lines and docstrings. For each
function, walk its Python syntax tree starting at complexity 1. Add one
for each `if`, `elif`, conditional expression, `for`, `while`, `and` and
`or`. Include each loop and filter in comprehensions and generators.

The loop remains the longest function. Every helper fits in 11 lines
or fewer. The two highest complexity counts belong to the weather break checks
in [`_scheduled_break`](../engine/match_clock.py) and the three role
filters in [`_role_skills`](../engine/attacks.py).
Keeping the filters together lets attack and defense use the
same skill cap.

The extra 60 lines provide named rules and explicit state, spread over
six files. Changes that cross rules still need a check of the match loop.
For example, the attack and its penalty must share the same boosts, even
when a timeout intervenes. The [seed 12 test](../tests/test_simulation.py)
`test_timeout_boosts_do_not_affect_a_penalty_on_the_same_attack` catches
an early boost. A change to referee bias on penalties can now be tested
directly with `test_penalty_selection_with_and_without_referee_bias`.

### Phase 4 tournament review

The [Phase 3 counting method](#phase-3-match-review) gives the following
local results for `v2.1.1` and `67407b0`. The current scope includes
`engine/tournaments.py`, `draws.py`, `standings.py`, `brackets.py` and
`schedule.py`. The legacy `TEAM_NAMES` list moved to `catalogue.py`,
outside these five files.

| Local measure | Release | Phase 4 |
| --- | ---: | ---: |
| Lines in `engine/tournaments.py` | 275 | 109 |
| Lines across the tournament modules | 275 | 327 |
| Longest function or method, in lines | 25 | 15 |
| Highest function complexity | 10 | 7 |
| Complexity of `update_standings` | 10 | 4 |
| Complexity of `Tournament._advance` | 10 | 4 |

The five callers below accounted for all 20 incoming calls in the
original Sigrid finding. The release column counts calls to
`engine.tournaments`. The remaining columns show their destinations
after the split. No interface calls `engine.schedule` directly.

| Caller | Release | Tournaments | Draws | Standings | Brackets |
| --- | ---: | ---: | ---: | ---: | ---: |
| `cli/tournaments.py` | 8 | 4 | 0 | 3 | 2 |
| `web/python/cup_lineups.py` | 1 | 1 | 0 | 0 | 0 |
| `web/python/tournament_file.py` | 5 | 1 | 0 | 4 | 0 |
| `web/python/world_cup_file.py` | 4 | 1 | 1 | 1 | 2 |
| `web/python/world_cup.py` | 2 | 0 | 2 | 0 | 0 |
| **Total** | **20** | **7** | **3** | **8** | **4** |

Count one site per direct call to an imported function, constructor or
`Tournament` class method in the Python syntax tree. Exclude imports
alone, properties and calls through instances such as `cup.record_result()`.
This reproduces the original counts for all five callers. The follow-up
coupling export omits `tournaments.py`, so its current count of seven
is a local estimate.

The five callers now have 22 sites. The two additions let the CLI and
browser share `qualifiers_per_group`. The split also introduced 15 calls
between the five engine modules. Including those calls, `standings.py`
has the highest local count at 14. The coupling export confirms that count.
The production Python component graph remains acyclic.

The extra 52 lines across these modules keep the rules separate from
progression. For example, changing Canon bonuses now touches
[`_points`](../engine/standings.py). Live tables and reconstructed
previous ranks use that same calculation. The [away win test](../tests/test_tournament_rules.py)
checks both sides of each threshold, and the [cup reference](#cup-reference)
checks the resulting tables after restore.

### Phase 5 CLI review

The [menu loop](../main.py) now handles exit, invalid choices and
replacement of the active teams. The table covers `main.py` and every
Python file under `cli/`, including the existing match and cup reports.

| Local measure | `v2.1.1` | `43649cb` |
| --- | ---: | ---: |
| Lines in `main()` | 126 | 16 |
| Complexity of `main()` | 42 | 5 |
| Longest CLI function, in lines | 126 | 28 |
| Highest CLI function complexity | 42 | 8 |
| Lines in `main.py` | 171 | 55 |
| Lines across the CLI | 311 | 358 |

These are local Python 3.11 measurements. Use the [Phase 3 counting
method](#phase-3-match-review) and add one decision per `except` clause.
The two handlers in the original loop bring its count from 40 to 42,
matching the Sigrid baseline. The next scan can confirm the new values.

The longest function is the existing 28-line `run_tournament()`.
The highest complexity belongs to [`_read_team()`](../cli/team_files.py),
which checks imported players. Of the 47 additional lines, two predate
Phase 5 and 21 came from the [failed-load fix](#cli-menu-reference)
in `a31d887`. The remaining 24 cover the menu and command split.
For example, changing a menu label or its action now touches one entry
in `_MENU`. The [menu tests](../tests/test_cli_menu.py) check the displayed
order and verify that edits and saves use the latest loaded collection.

In 100 sessions with seeds 0–99, output, saved bytes and final random
states matched `v2.1.1`. Another 11 sessions with seed 42 compared two
exhibitions, one House Cup and all three World Cup sizes under `standard`,
`canon` and `fifa`. The transcripts and final random states matched across
643 fixtures. For failed loads, the script output and files matched
`11a1101`, which already includes the recovery fix.

### Phase 6 browser Python baseline

The [CLI counting method](#phase-5-cli-review) reproduces the four high
complexity findings in `web/python/` at both `v2.1.1` and `3b6fb83`.
The six files contain 1,082 lines at the start of Phase 6.

| Function | Complexity | Lines | Behaviour to protect |
| --- | ---: | ---: | --- |
| `MatchSetup.save_lineup` | 26 | 36 | A rejected edit leaves the exhibition, saved badge and draft links intact. |
| `_recording` | 45 | 60 | Rebuild scores and statistics from events. Identify the first invalid fixture. |
| `HouseCupSession._command` | 37 | 72 | A watched result changes the table once, at full time. |
| `WorldCupSession._command` | 51 | 98 | Preserve the draw, fixture order and replay numbers across rounds. |

The [command tests](../tests/test_cup_commands.py) use the same
`report_file_errors=True` setting as [the browser](../web/js/engine.js).
Both cups must allow status and lineup reads while watching or replaying.
Exports remain blocked. An invalid second recording must return a
`fileError` naming match 2 on preview and restore, without changing the
live cup, saved teams, locks or random state. The [linked rename
test](../tests/test_house_cup_session.py) also checks that a rejected
badge leaves the original team available for kickoff.

The new tests detected three changes in each cup in separate local runs.
Those changes unlocked teams early, blocked lineup reads during a watched
match or allowed the wrong fixture to end a replay. Two more checks caught
accepting floating-point event points and losing a badge on a failed rename.

Run the focused checks from the repository root. They include the
[40 release checkpoints](#cup-reference) for saved games and replays.

```bash
python -m unittest tests.test_cup_commands tests.test_browser_bridge tests.test_house_cup_session tests.test_world_cup_session tests.test_tournament_file tests.test_world_cup_file tests.test_tournament_baseline
```

### Browser lineup saves

The [browser bridge](../web/python/bridge.py) resolves a creation by
name and an edit by ID. Both paths check locks. Replacing an existing
lineup by name requires confirmation of its ID and can change the order
of positions. Editing by ID preserves the original slots even on a
rename. The [bridge tests](../tests/test_browser_bridge.py) exercise
both paths with the same reversed roster.

`save_lineup()` checks the badge before releasing a saved name or
changing any shared lineup. An edit to a saved team updates My Teams
even when the request omits the save flag. Only the selected side of
an exhibition needs updating. A temporary edit leaves My Teams alone.

Local complexity fell from 26 to 7 in `save_lineup()`, which went from
36 to 15 lines. The three helpers peak at 8 in `_prepare_lineup()`.
Together these functions use 49 lines. Across seeds 0–49, 18 requests
per session matched `v2.1.1` for JSON responses or error messages,
catalogue and lineup data, badges, shared roster identity and random
state. The sessions included invalid IDs, replacement confirmations,
exhibition locks and renames between built-in teams and custom clubs.

### Tournament recording validation

Both cup importers use [`_recording()`](../web/python/tournament_file.py)
to rebuild a match from its plays. The loop checks each event against
the fixture, clock, lineups and previous play. `_tally_play()` credits a
regular save to the defending side and the attack to its opponent.
Penalties count separately and belong to the shooting side even on a
save. Each event gets a snapshot of the verified score in fixture order.

The [worker command tests](../tests/test_cup_commands.py) check which
error the player sees first. An invalid running score takes precedence
over bad statistics, then the final result. Even an equal-valued float
is invalid in an integer field. Canon group matches can end with an
attack and expiry at minute 240. A weather break cannot start there.
The [World Cup file tests](../tests/test_world_cup_file.py) also replay
a valid expiry and a tied knockout match.

Local complexity fell from 45 to 5 in `_recording()`, which went from
60 to 23 lines. The seven new helpers peak at 8. Together with the loop
they use 84 lines. A local comparison with `v2.1.1` rebuilt all 451
[reference recordings](#cup-reference) with 37,888 events. For each
match, 17 malformed variants changed fixture names, conditions, event
fields, the ending, statistics or result fields. All 7,667 errors matched
the release messages. Neither run consumed a random draw.

### House Cup commands

The [House Cup session](../web/python/house_cup.py) handles setup,
file imports and status before checking the active cup ID. For commands
that require an ID, a stale request fails before playback or confirmation
checks. Discarding a draft or completed cup needs no confirmation.
Abandoning a live cup requires explicit confirmation. During playback
the user must finish watching or end the replay before discarding.

Draft commands can change a lineup or start the cup. After kickoff,
recording and replay commands read completed fixtures. Watching the next
fixture leaves the table unchanged until `finish-watched` commits the
worker's pending result. The [session tests](../tests/test_house_cup_session.py)
cover stale requests, locks at full time and ending a replay of the final.

Local complexity fell from 37 to 8 in `_command()`, which went from 72
to 16 lines. The highest count in the module is now 9 in `_play_fixture()`.
The module grew from 127 to 139 lines. A local comparison used seeds
0–63 to exercise all 64 ways to watch or simulate six games. Each run
restored a linked cup after fixture three, then finished a separate
temporary cup in one command. Responses, errors, lineup links, locks
and random state matched `v2.1.1` after every request.

### World Cup commands

The [World Cup session](../web/python/world_cup.py) treats `start` with
no `cupId` as a direct simulation. It keeps the CLI's numbered player
names. Starting a draft requires its current ID. Passing `null` or the
ID of an earlier draw cannot start a new cup or bypass a draft edit.

The [session tests](../tests/test_world_cup_session.py) watch the last
group fixture in a 16-team Canon cup. The bracket appears only after
`finish-watched` records fixture 24. A request to replay fixture 25
before it has been played must leave fixture 24 available for replay.
The lookup counts completed results across rounds in fixture order.

Local complexity fell from 51 to 9 in `_command()`, which went from 98
to 13 lines. The new helpers peak at 9. The module grew from 237 to
256 lines. The existing `_update_draw()` and `_fill()` still measure
17 and 15 respectively.

A local comparison used seeds 0–11 for direct starts and custom draws
across all six size and rule combinations. Each run watched the last
group match and first knockout, restored the cup, finished it and
replayed fixtures across rounds. A separate temporary draw exercised
group simulation and confirmed discard. All 1,030 responses or errors,
including 360 rejected requests, matched `v2.1.1`. Team links, locks
and random state also matched after each request.

### Shared cup playback

Both browser sessions inherit [CupPlayback](../web/python/cup_playback.py).
Each session holds its own pending result and replay number. Watching a
match generates the result once. Only `finish-watched` commits it, and
the last fixture releases that cup's lineup locks. Replays read completed
results in fixture order across rounds.

The House Cup rejects unsupported actions before checking the fixture
number. The World Cup checks the number and schedule first, and handles
round and group simulation in its own session. The [command tests](../tests/test_cup_commands.py)
cover that ordering and interleave two cups with the same ID and team
library. Ending one replay leaves the other cup's export blocked.

The two sessions and World Cup file handler went from 495 lines to 469
including the new module. The highest local complexity in the shared
module is 7. Repeating both command comparisons against `v2.1.1` gave
identical responses, errors, team links, locks and random state for all
7,430 requests, including 3,432 rejections.

### Phase 6 browser Python review

The [local counting method](#phase-5-cli-review) gives the same values
for the four target functions at `v2.1.1` and at the start of Phase 6
(`3b6fb83`). Both “after” columns measure `d47428d`.

| Function | Complexity before | Complexity after | Lines before | Lines after |
| --- | ---: | ---: | ---: | ---: |
| [Save a lineup](#browser-lineup-saves) | 26 | 7 | 36 | 15 |
| [Validate a recording](#tournament-recording-validation) | 45 | 5 | 60 | 23 |
| [House Cup commands](#house-cup-commands) | 37 | 8 | 72 | 16 |
| [World Cup commands](#world-cup-commands) | 51 | 9 | 98 | 13 |

Across `web/python/`, peak complexity fell from 51 to 23 and the longest
function shrank from 98 to 36 lines. The remaining peaks are the existing
`_check_timing()` in `tournament_file.py` and `CupLineups.change()`,
respectively. All 38 new or changed functions measure at most 9 in
complexity and 23 lines. The next Sigrid scan can confirm the findings.

The trade-off is 42 extra lines and more functions to navigate. The
phase took browser Python from 1,082 to 1,124 lines and from 74 to 103
function definitions. Direct engine imports stayed the same. A change to
when a watched match updates the table now belongs in [one playback
module](../web/python/cup_playback.py). The [command tests](../tests/test_cup_commands.py)
check that finishing one cup's match leaves the other cup's table alone.

All 13 tests added during Phase 6 passed against `v2.1.1`. Repeating
the comparisons at `d47428d` matched the release on 900 lineup requests,
7,430 cup commands, 451 recordings and 7,667 invalid recording variants.
The 90 focused tests and all 212 Python tests passed on Python 3.11.9.
Chrome, Firefox and Edge each passed 779 integration checks and 25 playback
checks and loaded all 242 badges. The ZIP's SHA-256 digest stayed the same
through all three runs.

### Phase 7 JavaScript baseline

The JavaScript in `web/js/` is unchanged between `v2.1.1` and `d946e9a`.
The [nine high-complexity findings](#high-complexity-units) span five
files. Compare changes with the local column during development and
use the Phase 8 scan to confirm the Sigrid results.

| File and function | Sigrid complexity | Local complexity | Lines | Behaviour to protect |
| --- | ---: | ---: | ---: | --- |
| `worker.js` · `onmessage` | 26 | 26 | 78 | Report startup in order and route errors back to the requesting view. |
| `app.js` · `start.active.onmessage` | 50 | 49 | 111 | Ignore stale replies and update the catalogue before refreshing related views. |
| `lineup.js` · `submitLineup` | 39 | 39 | 66 | Preserve unchanged reports and confirm replacements before sharing edits. |
| `lineup.js` · `createLineupEditor` | 27 | 27 | 102 | Keep names, skills and badges in the draft until save. |
| `team-files.js` · `createTeamFiles` | 33 | 32 | 89 | Allow cancellation and retry without losing the selection. |
| `team-files.js` · `updateSelection` | 28 | 28 | 45 | Apply file order and block only selected locked teams. |
| `world-cup.js` · `setTeams` | 27 | 26 | 52 | Keep edited slots and linked teams consistent across filtered groups. |
| `world-cup.js` · `accept` | 46 | 45 | 90 | Restore the correct view and focus after a draw change, replay or import. |
| `world-cup.js` · `renderProgress` | 26 | 26 | 48 | Show the right table and bracket as the cup advances. |

The local check used Acorn 8.18.0 to read the JavaScript syntax tree.
Start each function at 1. Add one for each `if`, loop, `catch`,
non-default `case`, conditional expression and logical operator.
Count inline callbacks with their caller. Measure nested named functions
and functions assigned with `=` to properties such as `active.onmessage`
separately. Count physical lines excluding those nested functions,
blank lines and lines beginning with `//` after indentation. All nine
line counts match the export. Four local complexity counts are one lower.
The simulator and its tests require no JavaScript parser installation.

The [browser tests](../tests/browser.js) now exercise eight more cases.
They check startup order, a late failure after retry, three rejected
requests, file order after reverse selection and invalid previews for
both cups. The rejection tests change a request as it leaves the page
so the real worker and Python validation handle the error. A subsequent
valid action must still work in the same session.

Chrome passed all 787 integration and 25 playback checks and loaded 242
badges on separate builds of `v2.1.1` and `d946e9a`. In two temporary
builds, the new checks caught a missing worker identity check and a
World Cup edit failure sent to the dashboard instead of the open editor.
All 212 Python tests passed on the branch.

### Worker startup and commands

The [worker](../web/js/worker.js) ignores commands until the engine is
ready. Only one startup can run at a time. If loading fails, the worker
reports whether Python or the engine failed and allows another attempt.
Once ready, it ignores further startup requests.

The four lineup commands share an error phase. Both tournament commands
return the requesting cup and action, including on failure. A rejected
file preview returns a `fileError` to the importer. Exhibition simulation
locks the fixture before generating a result. Playback releases that
lock with a separate command that sends no reply.

The [browser tests](../tests/browser.js) send duplicate startup requests,
check rejected commands and verify that the same team selection fails
during playback and succeeds after unlocking. Chrome passed 794 integration
checks and 25 playback checks and loaded 242 badges on both `v2.1.1` and
the rebuilt branch. A separate local comparison used a simulated engine
to force failures during startup and each of the ten commands. Calls,
replies, error messages and retries matched the release.

Local complexity in `onmessage` fell from 26 to 4 and its size from 78 to
4 lines. The largest function is now `handleCommand()` at 28 lines and
complexity 8. The whole worker went from 82 to 69 lines.

### Page startup and recovery

Each connection in [the page controller](../web/js/app.js) tracks its
own startup step. A retry creates a new worker. Only that worker can
advance the startup display or interrupt the new session. During play,
a rejected edit, import, team selection or cup command clears the timer
and restores the controls. Cup errors go to the open lineup editor first.
Match and startup failures still stop the worker and offer a restart.

The [browser tests](../tests/browser.js) check the loading indicators,
Python version, retry focus and both late messages and late errors from
a replaced worker. Chrome passed 798 integration checks and 25 playback
checks and loaded 242 badges on both `v2.1.1` and the rebuilt branch.
A local comparison with simulated workers, timers and views matched the
release at 49 checkpoints, including timeouts at each startup step.

Local complexity in `active.onmessage` fell from 49 to 5 and its size
from 111 to 25 lines. The existing catalogue and fixture updates moved
together into `applyUpdate()` for the [next step](#catalogue-and-fixture-updates).

### Catalogue and fixture updates

The [page controller](../web/js/app.js) checks for a new or renamed team
before updating the catalogue. A rename clears the directory search so
the new card can receive focus. Editing players on an existing team keeps
the current search. The editor, team imports and cup restores all use
[`mergeCatalogueEntry()`](../web/js/identity.js) to update an existing
team in place, preserving references held by linked drafts.

Only a reply with exhibition teams prepares a new fixture. This keeps
the replay available when an unrelated team changes. A temporary badge
expires when its team leaves the matchup. The controller applies any cup
locks before enabling the controls and refreshing both cup views.

Local complexity in `applyUpdate()` fell from 26 to 4 and its size from
42 to 13 lines. The highest local complexity in `app.js` is now 9 in
`refreshViews()`. A comparison with simulated workers and views matched
`v2.1.1` at 88 checkpoints, including overlapping cup and exhibition
locks, restored teams and focus changes.

### Lineup submission

The [lineup editor](../web/js/lineup.js) validates the team name before
reading the player rows. Blank player names fall back to their role labels.
When a stored name already matches its label apart from casing, the editor
keeps the original spelling so an unchanged save preserves the replay.

An unchanged lineup can still need saving. A first save adds the team to
My Teams. Sharing a private cup lineup can replace a saved or exhibition
team and requires confirmation in either case. Applying that same lineup
only to the cup closes the editor immediately if nothing changed.

The [browser tests](../tests/browser.js) cover blank team names, role
labels through rename and export, and unchanged saves in a finished
exhibition and a private cup draft. A local comparison used a simulated
editor to check requests, warnings, focus and dialog state against
`v2.1.1`. All 3,600 submissions matched, including 360 confirmations.

Local complexity in `submitLineup()` fell from 39 to 9 and its size from
66 to 12 lines. The function and its seven helpers total 78 lines and
peak at complexity 9. The surrounding `createLineupEditor()` still
measures 27 ahead of the event handler review.

### Dependency checks

At `v2.1.1`, Sigrid reported **Root files → CLI → engine → Root files**.
The Phase 2 review compared direct Python imports between production
components in `v2.1.1` and `a052aef`. Each cell lists the other components
that the row imports. Repeated imports count once.

| Component | v2.1.1 | After the three moves |
| --- | --- | --- |
| Root files | CLI, engine | CLI, engine |
| CLI | Engine, root files | Engine |
| Engine | Root files | None |
| Web | Engine, root files | Engine |
| Tools | Engine | Engine |

The local Python component graph is now acyclic. A developer can copy
`engine/` and the country data to try a tournament rule in isolation.
Previously they also needed three Python files from the repository root.
The standalone cup test protects this use case. The three compatibility
wrappers still need maintenance when exposing new names to legacy callers.

All 511 original engine lines were in externally referenced modules. `tournaments.py`
accounted for 275 lines and 20 incoming calls from five modules,
`simulation.py` for 206 lines and `catalogue.py` for 30. The Phase 2 moves
left the tournament callers and match decision logic in place.

### Phase 4 Sigrid comparison

The supplied dashboards show 1 January 2027 and model 2026 for both
scans. The Phase 4 source archive came from `0ccaf84`. Its 906 engine
lines match the new component view. The screenshots do not display a
commit ID or the full analysis configuration.

| Rating | System baseline | Phase 4 system | Engine baseline | Phase 4 engine |
| --- | ---: | ---: | ---: | ---: |
| Maintainability | 3.2 | 3.6 | 1.2 | 3.1 |
| Unit complexity | 1.9 | 2.1 | 1.1 | 3.2 |
| Unit size | 2.9 | 3.2 | 1.9 | 4.6 |
| Unit interfacing | 3.0 | 3.5 | 1.1 | 3.3 |
| Module coupling | 3.9 | 4.4 | 0.6 | 3.1 |
| Component independence | 3.6 | 3.8 | 0.5 | 1.2 |
| Component entanglement | 2.4 | 4.1 | — | — |
| Duplication | 5.3 | 5.3 | 5.5 | 5.5 |

System entanglement cleared both goals. The rating reached 4.1 and
Sigrid no longer reports the cycle through root files, CLI and engine.
The one remaining finding is low-severity communication density. The
graph shows four incoming connections from root files, tools, CLI and
web to the engine. Engine maintainability and coupling both reached 3.1
against goals of 3.5. Engine volume rose from 511 to 906 lines while
root files fell from 492 to 238 as shared code moved into the engine.

#### Findings from the 2 January exports

The complexity CSV covers all 121 findings. The coupling and independence
CSVs contain engine rows only. The system view lists three coupling and
ten independence findings, so one coupling and two independence findings
are outside the supplied rows.

| Unit complexity | High | Medium | Low | Total |
| --- | ---: | ---: | ---: | ---: |
| System baseline | 15 | 42 | 68 | 125 |
| Phase 4 system | 14 | 42 | 65 | 121 |
| Phase 4 engine | 0 | 1 | 9 | 10 |

The [original match loop](#phase-3-match-review) dropped out of the
complexity findings. All 14 remaining high findings are from the
[baseline list](#high-complexity-units). The only medium engine finding
is `apply_weather_timeouts` at 12. It had the same score before moving
from the root to the engine.

**Component independence** remains the engine's lowest rating at 1.2
against a goal of 3.0. Sigrid flags eight engine interface modules
covering 430 of 906 lines (47.5%), down from 511 of 511. The eight are
`tournaments`, `draws`, `models`, `standings`, `brackets`, `results`,
`catalogue` and `simulation`. A local import count also included the
179 lines of `random_factors` because its root compatibility wrapper
imports it. Sigrid omitted it from the interface findings.

**Module coupling** has two low-severity engine findings. Both
`models.py` and `standings.py` have a fan-in of 14. The former finding
on `tournaments.py` at 20 is absent.

**Follow-up.** The [Phase 5 review](#phase-5-cli-review) covers `main()`
and the [Phase 6 review](#phase-6-browser-python-review) covers the four
browser Python findings. Phase 7 targets the nine [JavaScript functions](#high-complexity-units)
from this scan. Phase 8 will compare the results with Sigrid.

The system view reports 9.1K production lines and a **78% test code
ratio**, up from 70% at baseline. This compares code volumes and says
nothing about which lines the tests exercise. All five component rows
show zero test lines. The source ZIP contains 181 Python test methods
and browser suites under a separate `tests/` directory. The screenshots
do not establish how Sigrid attributes those files to components.

### Comparing future scans

The browser build omits the CLI and tests. To reproduce the complete
Phase 4 source snapshot with `dist/` available, run

```bash
git -c core.autocrlf=false -c core.eol=lf archive --format=zip -o dist/phase4.zip 0ccaf84
```

Compare the engine dependency cycle, match complexity, unit size and tournament
coupling with the January baseline. Review any new findings before starting
the interface refactors. Repeat the comparison in Phase 8.

Use the same analysis scope, component mapping and model where possible.
Record the scan date, commit, model, changed ratings, remaining high findings
and dependency cycles. Flag changes in scope or model. Include one concrete
example of a change that is now easier to make and the test that protects it.
If a new scan is unavailable, leave its results pending.
