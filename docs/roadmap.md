# Simulator roadmap

[Play the simulator](https://vladyslavsynytskyi.github.io/Quidditch_cup_simulation/)
or [read the latest release notes](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/releases/latest).
Update the checklist in the same commit as each completed milestone.

## Version 2.2.0 · Maintainability (in development)

Work on `refactor/maintainability` starts from `v2.1.1` (`2028022`).
Keep gameplay, saved files and both interfaces compatible throughout.
See the [baseline and review workflow](maintainability.md) for what to
measure and how to verify each change.

1. [x] **Behavioural baseline** before changing production code.
   - [x] Record the Sigrid findings, compatibility requirements and test results.
   - [x] [Compare 12 matches with v2.1.1](maintainability.md#match-reference),
     including 484 events, input rosters and the random state after each match.
     All 129 Python tests passed. In separate runs, the new checks caught
     altered commentary, an extra random draw and a changed player skill.
   - [x] [Compare cup progression, saves and replays with v2.1.1](maintainability.md#cup-reference)
     at 40 checkpoints across the House Cup, six World Cup formats and the
     European custom draw. The tests caught deliberate in-memory changes
     to the next fixture, replay commentary and random state.
   - Phase 1 passed all 131 Python tests. Chrome, Firefox and Edge each
     passed 779 integration and 25 playback checks and loaded 242 badges
     from the same ZIP. Production code is unchanged.
2. [x] **Engine boundaries.** Move shared models, results and random factors
   into the engine. Preserve legacy imports and verify the packaged worker.
   - [x] [Protect existing imports and worker startup](maintainability.md#engine-boundary-tests).
     All 10 focused checks and 135 Python tests passed. The new checks
     caught four deliberately introduced faults in separate local runs.
   - [x] Move team and player definitions to `engine.models`. Both import
     paths share the same classes, factories and role limits. All 136
     Python tests passed. Chrome passed 779 integration and 25 playback
     checks and loaded 242 badges from the rebuilt ZIP.
   - [x] Move match reports, events and statistics to `engine.results`.
     Both import orders returned the same classes. All 137 Python tests
     passed, including the `v2.1.1` match and cup comparisons. Chrome passed
     779 integration and 25 playback checks and loaded all 242 badges.
   - [x] Move match conditions to `engine.random_factors`. The match
     and cup reports and random states still match `v2.1.1`. All 138
     Python tests passed. Chrome passed 779 integration and 25 playback
     checks and loaded all 242 badges.
   - [x] Finish a House Cup and a 16-team World Cup using only the engine
     sources and country data. The [Python import review](maintainability.md#dependency-checks)
     found no remaining cycle between components.
   - Phase 2 passed all 140 Python tests. Chrome, Firefox and Edge each
     passed 779 integration and 25 playback checks and loaded 242 badges
     from the same ZIP. Both references were verified against `v2.1.1`.
3. [x] **Matches.** Separate clock, attack, Snitch, penalty and timeout
   decisions while preserving their order and the recorded event stream.
   - [x] Pin [timing and boost rules](maintainability.md#match-decision-order)
     against `v2.1.1`. All 143 Python tests passed. Each new test caught
     its corresponding rule change in a separate in-memory run.
   - [x] Separate roster preparation, match state and event recording.
     All 145 Python tests passed. A separate comparison with `v2.1.1`
     matched 600 reports, input rosters and random states across 200 seeds.
     Chrome passed 779 integration and 25 playback checks and loaded 242 badges.
   - [x] Extract the clock, time limit, Snitch and weather break decisions.
     All 149 Python tests passed. A comparison with `v2.1.1` across 400
     seeds and six time-limit settings matched 2,400 reports, input rosters
     and random states. Chrome passed 779 integration and 25 playback checks
     and loaded 242 badges.
   - [x] Isolate attacks, referee bias and the boost calculation shared
     by regular play and penalties. All 152 Python tests passed. A comparison
     with `v2.1.1` matched 2,400 reports, input rosters and random states
     using both sample and generated teams. Chrome passed 779 integration
     and 25 playback checks and loaded 242 badges.
   - [x] Extract strategic timeouts and boost scheduling. All 157 Python
     tests passed. A comparison with `v2.1.1` matched 2,400 reports,
     including 725 strategic timeouts, and the input rosters and random
     states. Chrome passed 779 integration and 25 playback checks and
     loaded 242 badges.
   - [x] Extract penalty scheduling, team selection and shot resolution.
     All 161 Python tests passed. A comparison with `v2.1.1` matched
     2,400 reports, input rosters and random states, including 1,513
     penalty goals and 2,150 penalty saves. Chrome passed 779 integration
     and 25 playback checks and loaded 242 badges.
   - [x] [Review the match loop and its helpers](maintainability.md#phase-3-match-review).
     Local complexity fell from 55 to 3 in the loop. The highest helper
     complexity was 7.
   - Phase 3 passed all 161 Python tests. Both references were verified
     against `v2.1.1`. The engine matched 12 exhibition recordings and
     451 cup recordings across eight tournaments, including restores
     at 40 checkpoints. Chrome, Firefox and Edge each passed 779
     integration and 25 playback checks and loaded 242 badges from
     the same ZIP.
4. [x] **Tournaments.** Isolate draws, standings and bracket calculations
   behind the existing tournament operations.
   - [x] [Protect tournament rules](maintainability.md#tournament-rules)
     before moving code. Six new tests passed against both `v2.1.1` and
     the branch and caught seven deliberate changes in memory. All 27
     focused checks and 167 Python tests passed. No shipped files changed.
   - [x] Separate [World Cup draws and replacements](engine.md#draw-weights).
     Across 200 seeds and three cup sizes, all 2,400 full draws, group
     redraws and partial fills matched `v2.1.1` in order and random state.
     All 170 Python tests passed. Chrome passed 779 integration and 25
     playback checks and loaded 242 badges from the rebuilt ZIP.
   - [x] Share [standings and ranking rules](engine.md#group-standings)
     across the engine, CLI and saved cup readers. Tables and rankings
     matched `v2.1.1` after each of 12,000 scripted fixtures across 2,000
     Standard and Canon groups. All 173 Python tests passed. Chrome
     passed 779 integration and 25 playback checks and loaded 242 badges.
   - [x] Separate [qualification, bracket seeding and knockout winners](engine.md#world-cup-brackets).
     All 1,200 scripted cups matched `v2.1.1` across both formats and
     all three sizes, including 15,600 knockouts and 2,012 tied scores.
     All 177 Python tests passed. Chrome passed 779 integration and 25
     playback checks and loaded 242 badges from the rebuilt ZIP.
   - [x] Separate [scheduling and round progression](engine.md#fixture-progression).
     Deferred and bulk play matched `v2.1.1` across 42 cups and 2,520
     fixtures, including complete reports and random states. All 181
     Python tests passed. Chrome passed 779 integration and 25 playback
     checks and loaded 242 badges from the rebuilt ZIP.
   - [x] [Review the five original tournament callers](maintainability.md#phase-4-tournament-review).
     Direct calls to `engine.tournaments` fell from 20 to 7. The five
     callers now use 22 sites across the tournament modules.
   - Phase 4 passed all 181 Python tests. Both references matched
     `v2.1.1`, covering 12 exhibition matches, 451 cup fixtures and 40
     restore checkpoints. Chrome, Firefox and Edge each passed 779
     integration and 25 playback checks and loaded 242 badges from
     the same ZIP.
   - [x] [Compare Phase 4 Sigrid ratings](maintainability.md#phase-4-sigrid-comparison)
     with the January baseline. System maintainability rose from 3.2 to
     3.6 and engine maintainability from 1.2 to 3.1.
   - [x] [Review the detailed findings](maintainability.md#findings-from-the-2-january-exports).
     Sigrid reports no component cycle and no high-complexity engine
     units. The 14 remaining high findings are in `main()` and the browser.
     Proceed with Phase 5 and review engine dependencies as callers change.
5. [x] **CLI.** Separate menu dispatch from input handling and reporting.
   - [x] [Protect menu sessions](maintainability.md#cli-menu-reference)
     before changing `main()`. Seven new tests passed against `v2.1.1`
     and caught seven deliberate changes in memory. All 24 focused
     CLI checks and 188 Python tests passed on the branch.
   - [x] Extract [team creation, player entry and display](../cli/teams.py).
     Across 100 seeded sessions, terminal output, saved JSON bytes and
     final random states matched `v2.1.1`. All 26 focused CLI checks
     and 190 Python tests passed.
   - [x] Isolate [team file prompts and JSON handling](../cli/team_files.py).
     The original `main.save_teams` and `main.load_teams` imports still work.
     Output, file bytes and random state matched `v2.1.1` in 100 sessions.
     All 28 focused CLI checks and 192 Python tests passed.
   - [x] [Keep unsaved teams on failed loads](maintainability.md#cli-menu-reference).
     A valid empty list still clears the collection. Both bundled team
     lists loaded correctly and 100 successful sessions matched `v2.1.1`.
     All 31 focused CLI checks and 195 Python tests passed.
   - [x] Separate match and tournament prompts from simulation. Across
     11 seeded sessions covering 643 fixtures, terminal output and final
     random states matched `v2.1.1` for exhibition play, the House Cup
     and every World Cup size with `standard`, `canon` and `fifa`.
     All 33 focused CLI checks and 197 Python tests passed. A separate
     test setup fix for saved links in custom draws passed 500 seeds.
   - [x] [Share menu labels and commands](maintainability.md#cli-menu-reference).
     The `python main.py` session with invalid choices, failed loads and
     a restored roster matched the previous commit byte for byte. All 35
     focused CLI checks and 199 Python tests passed. The 100 save and
     reload sessions and 11 gameplay sessions still matched `v2.1.1`.
   - [x] [Compare CLI sessions and complexity with the release](maintainability.md#phase-5-cli-review).
     Local complexity fell from 42 to 5 in `main()` and peaked at 8 across
     the CLI. All 199 Python tests passed. Chrome, Firefox and Edge each
     passed 779 integration and 25 playback checks and loaded all 242
     badges from the same ZIP.
6. [x] **Browser Python.** Separate cup setup, live play, replay and file
   validation while preserving shared lineup and lock rules.
   - [x] [Protect the browser command interface](maintainability.md#phase-6-browser-python-baseline).
     Three new tests passed on both `v2.1.1` and the branch. They caught
     eight deliberate faults in memory. All 80 focused checks and 202
     Python tests passed. Production files are unchanged.
   - [x] [Separate lineup selection and validation from applying edits](maintainability.md#browser-lineup-saves).
     All 900 requests across 50 seeds matched `v2.1.1`. All 82 focused
     checks and 204 Python tests passed. Chrome passed 779 integration
     and 25 playback checks and loaded 242 badges from the rebuilt ZIP.
   - [x] [Separate event checks, scoring and result validation](maintainability.md#tournament-recording-validation).
     All 451 recordings and 7,667 rejection messages matched `v2.1.1`.
     All 84 focused checks and 206 Python tests passed. Chrome passed
     779 integration and 25 playback checks and loaded all 242 badges
     from the rebuilt ZIP.
   - [x] [Separate House Cup draft, live and replay commands](maintainability.md#house-cup-commands).
     All 6,400 requests matched `v2.1.1`, including 3,072 rejections.
     All 86 focused checks and 208 Python tests passed. Chrome passed
     779 integration and 25 playback checks and loaded all 242 badges
     from the rebuilt ZIP.
   - [x] [Separate World Cup setup, draw changes and live commands](maintainability.md#world-cup-commands).
     All 1,030 requests matched `v2.1.1` across the six World Cup formats.
     All 88 focused checks and 210 Python tests passed. Chrome passed
     779 integration and 25 playback checks and loaded all 242 badges
     from the rebuilt ZIP.
   - [x] [Share playback rules while preserving each cup's commands and messages](maintainability.md#shared-cup-playback).
     All 7,430 requests matched `v2.1.1` across both cups. All 90 focused
     checks and 212 Python tests passed. Chrome passed 779 integration
     and 25 playback checks and loaded all 242 badges from the rebuilt ZIP.
   - [x] [Compare browser Python complexity and behaviour with the release](maintainability.md#phase-6-browser-python-review).
     Local complexity peaked at 9 across the new and changed functions.
     All 13 new tests passed on `v2.1.1` and all 212 Python tests passed
     on the branch. Chrome, Firefox and Edge each passed 779 integration
     and 25 playback checks and loaded all 242 badges from the same ZIP.
7. [ ] **JavaScript.** Simplify worker messages, lineup editing, file
   selection and World Cup rendering without changing the controls.
   - [x] [Establish the JavaScript baseline and protect worker recovery](maintainability.md#phase-7-javascript-baseline).
     Chrome passed 787 integration and 25 playback checks and loaded
     all 242 badges on both `v2.1.1` and the branch. All 212 Python
     tests passed. The new checks caught two deliberate faults in
     temporary builds.
   - [x] [Separate worker startup from command handling](maintainability.md#worker-startup-and-commands).
     All ten commands matched `v2.1.1` in a local comparison. All 37
     focused checks and 212 Python tests passed. Chrome passed 794
     integration and 25 playback checks and loaded all 242 badges on
     both the release and the rebuilt branch.
   - [x] [Separate page startup, retry and error handling](maintainability.md#page-startup-and-recovery).
     All 49 local checkpoints matched `v2.1.1`. All 37 focused checks and
     212 Python tests passed. Chrome passed 798 integration and 25 playback
     checks and loaded 242 badges on both the release and the rebuilt branch.
   - [x] [Separate catalogue and fixture updates from view refreshes](maintainability.md#catalogue-and-fixture-updates).
     All 88 local checkpoints matched `v2.1.1`. All 37 focused checks and
     212 Python tests passed. Chrome passed 804 integration and 25 playback
     checks and loaded 242 badges on both the release and the rebuilt branch.
   - [x] [Separate lineup validation, player collection and save decisions](maintainability.md#lineup-submission).
     All 3,600 simulated submissions matched `v2.1.1`. All 37 focused
     checks and 212 Python tests passed. Chrome passed 809 integration
     and 25 playback checks and loaded 242 badges on both the release
     and the rebuilt branch.
   - [ ] Simplify lineup editor event handlers. Preserve draft names,
     badges, ratings and replacement confirmations.
   - [ ] Separate team file selection and conflict rules from dialog
     updates. Keep file order, import destinations and download fallback.
   - [ ] Separate World Cup draft synchronisation from group rendering.
     Preserve vacancies, linked teams, open rows and keyboard focus.
   - [ ] Route World Cup replies by action and stage. Preserve restores,
     watched results and the return to the original replay button.
   - [ ] Simplify World Cup progress updates. Keep standings, the visible
     group, bracket, skills and champion in sync.
   - [ ] Compare all nine functions and their helpers with the baseline.
     Run the Python suite and verify one ZIP in Chrome, Firefox and Edge.
8. [ ] **Reassessment and release.** Compare Sigrid scans, review remaining
   risks, rerun cross-browser checks and follow the [release process](development.md#publish-a-github-release).
   - [ ] Compare the system-wide test code ratio with 70% at baseline
     and 78% after Phase 4. Record any changes to test classification.

## [Version 2.1.1 · Confirmation prompts](releases/v2.1.1.md)

- [x] Add [optional confirmation prompts](manual.md#confirmation-prompts)
  for World Cup draw changes and bulk simulation in both cups. Start
  with prompts on and remember the choice in the browser.
- [x] Let **Change setup** follow the same preference in both cups.
  Keep confirmations for abandoning a cup after kickoff, clearing
  results, replacing cups on import and deleting or overwriting saved teams.
- [x] Add [16 example clubs](../European-Clubs-16.json) and a
  [ready-to-play World Cup](../European-Clubs-Cup.json). Check that
  both files import with the same lineups and badges.

All 127 Python tests passed locally. Chrome, Firefox and Edge each
passed 779 integration checks and 25 playback checks and loaded all
242 badges. The checks cover changes across reloads, blocked storage
and protected actions with prompts off.

## [Version 2.1.0 · Custom World Cups](releases/v2.1.0.md)

The [World Cup draw](manual.md#customise-the-draw) starts with countries
and lets players change group positions before kickoff. Each team name
can appear only once across the whole cup.

1. [x] Give each group four editable positions. Preserve retained lineups,
   reject incomplete draws at kickoff and support saving edited country draws.
2. [x] Reuse the Exhibition picker to replace a team or confirm a swap with
   a team already in another position.
3. [x] Clear or randomise one group, clear the whole draw, fill only empty
   positions and keep the existing full redraw.
4. [x] Allow countries and houses in both modes. Include all saved teams
   and custom clubs in **Use My Teams**. Keep **Temporary teams** isolated.
   Coordinate saved lineup edits and locks across Exhibition and both cups.
5. [x] Show each group's seven player skills and team ratings below the
   fixtures in standings order.
6. [x] Show surviving teams in bracket order, paired by fixture. Highlight
   the next match and offer rating and alphabetical sorting.
7. [x] Extend custom draw files to cover houses and clubs. Check imports,
   saved-team conflicts and resuming old and new cups.
8. [x] Verify keyboard and mobile layouts, run regression and browser
   tests, and update the player manual and release notes.

Local verification on Windows passed all 126 Python tests. Chrome, Edge
and Firefox each passed 759 integration checks and 25 playback checks
and loaded all 242 badges from the same ZIP. The import checks also
covered 16 checkpoints generated from the `v2.0.0` and `v2.0.2` tags.

## [Version 2.0.2](releases/v2.0.2.md)

- [x] Document [third-party credits](legal.md) and display the fan project notice in both interfaces.
- [x] Replace the population table with [Natural Earth draw weights](engine.md#draw-weights) and verify existing cup files.
- [x] Rename the rules called FIFA in the historical notes below to **Standard**. Keep the saved format compatible.
- [x] Publish the [tested browser ZIP](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/releases/tag/v2.0.2) from the [Pages deployment](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/actions/runs/52595171813).

## What shipped on the browser branch

The original eight browser phases are complete. Their numbering is separate
from the Version 2.2.0 work above. We built a playable exhibition match first,
so the development phase numbers differ from the original feature plan.

The `archive/browser-gui` tag preserves the [61 development commits](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/commits/005be9fbdb926a825a8cf39baf4161ca12df838f/)
that became Version 2.0.0 on `main`. See the [development guide](development.md)
for local setup, tests and deployment.

| Original objective | Progress | Remaining work |
| --- | --- | --- |
| 1. Engine refactoring | Complete | Keep the CLI and browser on the same Python rules. |
| 2. Browser integration | Complete | Keep the static package and Pyodide worker in sync. |
| 3. Visual foundation | In place | Keep Exhibition, Teams and Cups usable across screen sizes. |
| 4. Match simulator | Playback verified on the public site | Keep playback tests green. |
| 5. Team manager | Private and linked lineups, optional import choices and independent locks | Preserve keyboard navigation and lock feedback. |
| 6. Tournament interface | House Cup and all six World Cup formats verified online | Keep tournament exports compatible. |
| 7. Visual polish | Complete | Follow up on spoken match feedback in Narrator. |
| 8. Testing and release | [Version 2.0.0 released](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/releases/tag/v2.0.0) | Keep release notes and screenshots current as the interface changes. |

Development phase 1 covered the engine. Phase 2 delivered the browser runtime
and playable exhibition. Phase 3 added team selection, random matchups,
lineup editing, custom badges, team files and playback integration (`0763ba2`).
Phase 4 added navigation and My Teams, with shared rosters, selective imports
and exports, and a tested way to restore a matchup after reloading.
Phase 5 delivered the four-house round robin with match playback, standings,
replays and portable tournament files.
Phase 6 delivered the World Cup in all six configurations, including
group qualification, knockout brackets, playback and saved tournaments.
Phase 7 added weather backgrounds, play cues, tournament progression,
champion banners, motion preferences and keyboard and screen reader support.

## Development milestones

Estimates are rough development hours, including tests and documentation.
They assume the current Python engine, browser worker and static hosting model.

### 4. Navigation and team management · Complete

Keep the exhibition playable on first load. Add navigation that makes
room for Teams and, once playable, Cups. Avoid a mandatory start screen.

Milestones

Commit 2 brought creation, file handling and exhibition selection forward
so every way to change a team follows the same ownership and lock rules.

- [x] **1. Navigation and history.** Exhibition opens by default. Teams
  shows a searchable directory with shared badges and filters. Switching
  views preserves the fixture and report and pauses live play or replay.
- [x] **2. Temporary and saved teams.** Start My Teams empty and prepare two
  random countries for quick play. Discard temporary lineups and badges
  when replaced. Share one saved roster per name across both views.
- [x] **3. Team creation.** Create a club or enter a built-in name. Preview
  the existing badge on a name match and confirm before replacing a lineup.
  Allow reusable country and house artwork, uploaded images, role labels,
  player names and manual or random skills. Preserve badge choices in files.
- [x] **4. Team management.** Rename or remove saved teams from either view.
  Release built-in names and badges, keep renamed teams in place and confirm
  removals. A selected country or house gets a fresh temporary roster. For
  a selected club, choose a replacement. Lock participants through pauses
  and replays and preserve reports when editing unrelated teams.
- [x] **5. Collection files.** Select all teams by default on import or
  export and allow a subset in both views. Apply conflict and match lock
  checks to selected imports. Use file order for the exhibition matchup.
- [x] **6. Exhibition selection.** Saved names appear under My Teams and leave
  Countries and Houses. The combined list and random draw use each name once.
  Verify that saving every country and house still permits new custom clubs.
- [x] **7. Integration and documentation.** Check keyboard focus, narrow
  screens and landscape layouts. Play, export, reload and restore two clubs
  with a renamed team, a removed club and both uploaded and bundled badges.
  Document keyboard controls and how to restore a matchup.

Verified against the static ZIP in Chrome, Edge and Firefox. The browser
tests import the original export after a reload and play another match
without editing JSON or opening the CLI.

### 5. House Cup · Complete

Run a four-house round robin in the existing browser worker. Each house
plays the other three once. Keep the CLI rules of one point for a win,
half a point for a draw and zero for a loss. The engine breaks ties by
score difference, then total points scored, then the original house order.

#### Choose how the cup uses teams

Both modes offer the same lineup editor before **Start cup**. Review all
four houses, edit player names and skills, roll new skills and change badges.
Show the source of each lineup. Never pull in a temporary Exhibition lineup
automatically.

| Setup mode | Before kickoff | During the cup |
| --- | --- | --- |
| **Use My Teams** | Choose any saved houses to reuse, including none. Generate the remaining lineups. Offer **Save to My Teams** for each generated house. | Lock every linked house across Cups, Teams and Exhibition for the entire tournament. |
| **Temporary teams** | Generate four fresh lineups just for this cup. All edits stay in Cups. Offer no link or save action to My Teams. | Keep the cup lineups fixed. Identically named teams elsewhere remain independent. |

- In **Use My Teams**, editing a linked house in any view updates it in
  every view that uses it. Warn before shared changes and respect existing
  match locks. If a linked house is renamed away or removed during setup,
  flag the empty slot for review before kickoff.
- Generating a lineup never overwrites a saved house. A generated house
  becomes shared when explicitly saved. Confirm replacement if its name
  already has a lineup. Until then, label it as cup-only. This lets a
  visitor reuse two houses and try two fresh lineups without losing work.
- **Start cup** freezes all four lineups and badges. Enforce shared locks
  in the worker and UI, including between fixtures and during pauses.
  Block edits, renames, removal and replacement imports for linked houses.
  Unrelated teams remain manageable.
- Release cup locks at full time of the last fixture or on confirmed
  abandonment. Keep recordings and their original lineups available for
  review while the finished cup is open. Replays never write back to My
  Teams. Discard private cup data when the cup is discarded or replaced.
  A tournament file keeps its own copy of those lineups.

#### Save and restore a tournament

- Offer **Export tournament** between fixtures and after the cup finishes.
  Disable it during simulation, live playback and replay, including pauses.
  A watched result becomes eligible only at full time or **Skip to end**.
  Enforce the same boundary in the worker so a save cannot reveal the result
  of a match still on screen.
- Use a separate, versioned tournament JSON file. Include the format, rules,
  house order, lineup sources, all players, skills and badges, fixture order,
  completed scores, statistics, conditions and ordered events. Preserve the
  table, next fixture and champion when applicable. The file must work in
  a fresh tab without a separate team import.
- Offer **New tournament → Import tournament**. Preview the houses, progress
  and next fixture or champion. Continuing after three completed fixtures
  opens match four as the next fixture. A completed cup opens the final
  standings with all six replays available. Importing the same file again
  lets the visitor start again from that saved point. Never resimulate past
  matches. Future fixtures use fresh randomness.
- Start every import with all four houses unchecked. Let the visitor
  save missing houses, reuse matching teams or confirm replacements
  regardless of the original setup mode or lineup source. Respect
  existing locks. Keep unchecked teams private. Lock selected houses
  only for the remaining matches of an unfinished cup. Completed cups
  allow saving teams without locking them or changing their recordings.
- Validate before replacing anything. Check file type and version, four
  distinct houses, legal rosters and images, the six scheduled pairings
  and a continuous sequence of completed results. Check event order, scores
  and statistics. Rebuild the table, next fixture and champion from the
  results using Python's tournament rules and reject inconsistencies.
  Explain errors and leave the current cup, teams, locks and Exhibition
  untouched on failure or cancellation. Confirm before replacing a live cup.

Planned commits

- [x] **1. Connect the tournament engine.** Package `engine/tournaments.py`.
  Give the worker a separate cup session with a schedule, standings,
  next fixture and recordings available by fixture number. Test all six
  pairings, reject duplicate advances and compare the packaged results
  with Python using controlled randomness in tests only.
- [x] **2. Manage linked and temporary lineups.** Implement the two setup
  modes, explicit saving, shared updates and tournament locks. Test no
  saved houses, partial reuse, full reuse and independent same-name teams.
- [x] **3. Build the setup screen.** Add **Cups** beside Exhibition and Teams
  so the setup is accessible before kickoff ships. Show the mode choice and house
  selection, then preview four badges, lineups and team ratings. Reuse
  the lineup editor, with clear save and replacement warnings. Verify
  that cancelling a draft leaves saved rosters unchanged.
- [x] **4. Make the cup playable.** Connect setup to the six fixtures, next
  matchup and ranked table. Show linked locks in every view. **Simulate
  next** advances one fixture. Verify that navigation preserves the cup,
  exhibition lineup and report independently. Show the champion after the
  sixth match and allow confirmed abandonment or closure to return to setup.
- [x] **5. Watch the next match.** Reuse the match viewer and playback
  controls. Keep the pre-match table visible until full time or **Skip to
  end**. Pause on navigation and offer **Resume** on return. Test that
  neither repeated clicks nor navigation can advance the cup twice or
  reveal a score early. Keep **Rematch** exclusive to exhibitions.
- [x] **6. Finish and revisit the cup.** Add **Finish cup**, the champion
  view, replay for every completed fixture and a confirmed **New cup**
  action. Check that replays consume no randomness, leave standings unchanged
  and return to the cup. Starting over keeps My Teams and Exhibition intact.
- [x] **7. Save and restore tournament state.** Add a versioned file format
  and validated Python restoration. Test each fixture boundary, completed
  cups, invalid files, exact replays and continuing without double counting.
- [x] **8. Add tournament file controls.** Connect export and import to the
  dashboard and new tournament flow. Include file naming, preview, link
  choices, replacement confirmation and mid-game restrictions.
- [x] **9. Verify and document.** Exercise both modes and watched, simulated
  and mixed schedules, including a watched final match. Export, reload,
  import and finish a partial cup. Reopen a completed cup and replay it.
  Check lock release, keyboard focus, mobile layouts and the static ZIP
  in Chrome, Edge and Firefox. Document scoring, team links and cup files.

Verified all 64 combinations of watched and simulated fixtures against
an uninterrupted cup in Python, with a restore after game three. The
static ZIP passed playback, browser integration and badge checks in Chrome,
Edge and Firefox. The browser checks covered private and linked imports,
a watched final after reload, lock release and replaying archived results.

### 6. World Cup · Complete

Use the existing weighted country draw and Python tournament rules.
Each group of four plays six games. Tell visitors how many teams advance
and how ties are settled before they start.

| Rules | Group matches | Qualification | First knockout round |
| --- | --- | --- | --- |
| FIFA | Play until the Snitch is caught. A win earns 1 point and a draw earns ½. | Top two per group | Winners play runners-up from the neighbouring group. |
| Canon | Group games have a 240-minute limit. A win earns 2 points plus a margin bonus. A draw earns 1. | Group winners only | Rank winners across groups and pair high seeds with low seeds. |

Canon awards an extra 1, 3 or 5 points for a winning margin strictly
above 50, 100 or 150 respectively. After points, Canon ranks teams by
most catches, then least total catching time. Both formats then use score
difference, points scored and original draw order. Knockout games have
no clock limit. The Snitch catcher advances on a tied score.

| Countries | Groups | FIFA fixtures | Canon fixtures |
| --- | --- | --- | --- |
| 16 | 4 | 31 | 27 |
| 32 | 8 | 63 | 55 |
| 64 | 16 | 127 | 111 |

#### Planned commits

- [x] **1. Connect the World Cup engine.** Run each size and ruleset in
  the browser worker. Return compact schedules, tables, qualifiers and
  winners. Fetch recordings on demand. Check draw and result parity with
  native Python and measure a full 64-country cup.
- [x] **2. Manage country lineups.** Prepare the draw before kickoff.
  Support temporary squads and optional My Teams links, editing, badges,
  replacement confirmation and shared locks. Preserve the exhibition and
  House Cup when a draft is cancelled.
- [x] **3. Build World Cup setup.** Add a format choice under Cups. Explain
  the two rulesets, preview the weighted draw, allow a redraw and make all
  groups and lineups easy to review on a phone.
- [x] **4. Play the group stage.** Show the next fixture, group selector,
  standings, tie-break statistics and qualification places. Distinguish
  provisional positions from confirmed qualifiers. Advance one fixture,
  one group or the entire group stage.
- [x] **5. Play the knockouts.** Connect the bracket to the engine's actual
  pairings and winners. Support round-by-round progress, finishing the cup,
  the champion view and starting over with confirmation.
- [x] **6. Watch and replay fixtures.** Reuse the match viewer. Keep results
  hidden until full time, handle timed endings and tied knockouts, and
  restore focus to the right group or bracket after replay.
- [x] **7. Save and validate World Cup files.** Preserve the draw, rules,
  lineups and recordings. Rebuild qualifiers and the bracket from results.
  Reject inconsistent files and keep House Cup files compatible.
- [x] **8. Add browser file controls.** Preview, export and resume either
  format. Start all team choices unchecked, allow explicit saves and
  replacements, and protect active games and unsaved progress.
- [x] **9. Verify and document.** Exercise all six configurations, including
  a reload during knockouts, archived replays, mobile layouts and keyboard
  navigation. Check the packaged ZIP in Chrome, Edge and Firefox and
  compare 64-country performance with the first measurement.

#### Commit 1 measurements

The packaged site passed 421 integration checks, 25 playback checks and
242 badge loads in each browser. All 91 Python tests passed. The draw now
keeps countries in selection order before shuffling, so separate Python
processes agree when tests supply the same random state.

Each timing covers one 64-country draw through the final in an already
running worker. The three headless browsers ran concurrently. Times exclude
startup and screen rendering. Sizes measure the final JSON summary in UTF-8.

| Browser | FIFA (127 fixtures) | Canon (111 fixtures) |
| --- | --- | --- |
| Chrome | 235 ms, 21,404 bytes | 126 ms, 22,501 bytes |
| Edge | 313 ms, 21,666 bytes | 115 ms, 22,266 bytes |
| Firefox | 445 ms, 21,469 bytes | 182 ms, 22,218 bytes |

#### Commit 2 verification

All 96 Python tests passed. Drafts kept their groups and player skills
through kickoff for all six formats. Closing one cup left the other cup's
locks intact. The packaged ZIP passed 427 integration checks, 25 playback
checks and 242 badge loads in each of Chrome, Edge and Firefox. Worker tests
covered a redraw, imported PNG, shared edits, lock release and frozen badges.

#### Commit 3 verification

The Cups switcher keeps both tournaments in memory. The World Cup draw
supports group filtering, lineup editing, links and confirmed redraws.
Basic simulation controls arrived early so a draw can be played through
the final. Scores are available by round. Standings and the bracket follow
in commits 4 and 5.

All 96 Python tests passed. Chrome, Edge and Firefox each passed 456
integration checks and 25 playback checks and loaded all 242 badges from
the packaged site. Tests covered all six fixture counts, 64 countries at
320, 768 and 1280 pixels, shared edits, simultaneous locks and completing a
27-match Canon cup while the House Cup remained active.

#### Commit 4 verification

The group selector keeps the playing order fixed. The table shows provisional
places during play and confirmed qualifiers after each group's sixth match.
The last completed group remains visible while the banner moves to the next
fixture. Final tables remain available through the knockouts.

All 97 Python tests passed. Chrome, Edge and Firefox each passed 476
integration checks and 25 playback checks and loaded all 242 packaged badges.
Browser tests compared records with fixture scores across all groups in
a 16-country Canon cup and a 64-country FIFA cup. They also checked
qualification counts, cancellation, stopping before the first knockout
match and the tie-break view at 320, 768 and 1280 pixels.

#### Commit 5 verification

The bracket follows the next fixture and fills later rounds as teams
advance. Phones show one round at a time. Larger draws use pages of four
matches. The champion view keeps the final score, record, bracket and
group tables available until the visitor confirms a new cup.

All 97 Python tests passed. Chrome, Edge and Firefox each passed 497
integration checks and 25 playback checks and loaded all 242 packaged badges.
Browser tests traced all 31 knockout winners in a 64-country FIFA cup
and all three in a 16-country Canon cup. They also checked paging,
partial pairings, round boundaries, champion records and cancelling a restart.

#### Commit 6 verification

World Cup fixtures use the shared match viewer. The worker holds each
watched result until full time. Replays use the kickoff lineups and
original recording without advancing the cup or consuming random draws.

All 99 Python tests passed. Chrome, Edge and Firefox each passed 520
integration checks and 25 playback checks and loaded all 242 packaged
badges. Checks covered timed results, tied knockouts, pausing between
cups, replaying the final and returning to the same group or bracket
fixture, including after switching to a phone layout.

#### Commit 7 verification

The worker exports, previews and restores version 1 World Cup files.
It rebuilds the group tables and bracket from the recorded matches
before applying any My Teams choices. House Cup files keep their
existing format. Group stage now precedes Knockouts in the navigation.

All 104 Python tests passed, including checkpoint comparisons across
all six formats, a clock expiry at minute 240 and a tied semifinal.
Chrome, Edge and Firefox each passed 526 integration checks and 25
playback checks and loaded all 242 packaged badges. In Chrome, a fresh
worker reopened a 127-match FIFA archive and exported identical JSON.

#### Commit 8 verification

The shared tournament dialog supports both cup formats. World Cup previews
show the rules, progress, next fixture or champion, and searchable group
standings. Every country starts unchecked. The preview asks for confirmation
before replacing the open tournament, overwriting saved teams or changing
the current Exhibition lineup.

All 104 Python tests passed. Chrome, Edge and Firefox each passed 557
integration checks and 25 playback checks and loaded all 242 packaged
badges. The tests used simulated file dialogs, restored a 64-country
Canon cup at match 98 after a reload, replayed the opener with its custom
badge and reopened the final results. They also covered cancellation,
invalid files, country selection, replacement and lock release.

#### Commit 9 verification and performance

The packaged site passed 589 integration checks and 25 playback checks
and loaded all 242 badges in each of Chrome, Edge and Firefox. All 104
Python tests passed. The interface checks cover every size and ruleset,
mobile layouts, a reload during knockouts and the archived final. File
dialogs were simulated. Keyboard focus now stays on a working control at
both ends of the group and bracket lists. Keyboard users can skip the
optional country checkboxes when importing.

In a separate comparison, each browser ran the packaged engine with the
same test seed as native Python. All six draws, lineups, standings,
brackets and 414 match recordings agreed, including timed Canon games
and a tied semifinal. Normal play continues to use fresh randomness.

The measurements below repeat the commit 1 procedure with three headless
browsers running concurrently. Each cell shows the initial and final
measurements for one draw through the final in an already running worker.
The byte counts cover the final JSON summary only.

| Browser | FIFA time | FIFA bytes | Canon time | Canon bytes |
| --- | --- | --- | --- | --- |
| Chrome | 235 → 343 ms | 21,404 → 21,415 | 126 → 157 ms | 22,501 → 22,224 |
| Edge | 313 → 358 ms | 21,666 → 21,317 | 115 → 150 ms | 22,266 → 22,218 |
| Firefox | 445 → 324 ms | 21,469 → 21,328 | 182 → 209 ms | 22,218 → 22,047 |

Five of the six runs took longer. Firefox's FIFA run was faster.
All six finished within 358 ms, and summary sizes changed by at most
349 bytes. Each run used a fresh draw, so match lengths and browser
workloads varied. These single samples cannot establish a lasting
performance change.

### 7. Visual polish and accessibility · Complete

Keep the score, controls and results easy to follow at every speed. Avoid
flashes and overlapping effects. At high speed or when skipping, show the
latest state and drop any stale effects. Respect reduced motion throughout.
Keep the simulator silent. Any future sound should be optional and have
its own controls.

- [x] **1. Visual foundation.** Share control styles, spacing and focus
  indicators across views. Follow the device by default and let users
  choose reduced motion in Preferences. Keep playback independent.
- [x] **2. Live match feedback.** Show one cue for the latest goal, save,
  penalty or Snitch catch in Exhibition and both cup viewers. Keep cues
  still at 4× and 8×, on manual jumps and with reduced motion enabled.
- [x] **3. Match atmosphere.** Show all five recorded weather conditions
  with still stadium artwork and a labeled icon beside the clock. Preserve
  the weather on replay, including imported tournament recordings.
- [x] **4. Tournament progression.** Highlight standings changes,
  qualification and advancement through the knockout bracket.
- [x] **5. Champions.** Frame the winner's crest with gold laurels and
  show the final record. Jump to the House Cup standings or replay the
  World Cup final directly from the banner.
- [x] **6. Accessibility and responsive layouts.** Give each results grid
  one Tab stop, combine match announcements, improve field contrast and
  keep controls in view on short screens.
- [x] **7. Final verification.** Test the packaged interface across browsers,
  motion settings and playback speeds. Review performance and update the docs.

#### Commit 1 verification

All 104 Python tests passed. Chrome, Edge and Firefox each passed 604
integration checks and 25 playback checks and loaded all 242 badges from
the packaged site. Separate Chrome checks covered live device changes,
reloading a saved preference, blocked storage and keyboard navigation.
Repeatedly moving the pointer across Simulate match produced at most one
shadow transition at a time and none with reduced motion enabled.

#### Commit 2 verification

All 104 Python tests passed. Chrome, Edge and Firefox each passed 615
integration checks and 25 playback checks and loaded all 242 badges.
A controlled recording covered both penalty outcomes, a break, a filtered
jump, replay and clock expiry. In Chrome, switching to reduced motion during
a goal stopped the movement immediately. A separate finish confirmed that
the Snitch label stays with the catcher even when the opponent wins.

#### Commit 3 verification

All 104 Python tests passed. Chrome, Edge and Firefox each passed 625
integration checks and 25 playback checks and loaded all 242 badges.
Checks covered all five skies, missing or unfamiliar weather, the House Cup
viewer and a World Cup recording restored from a file. In Chrome, the
weather label and clock fit at nine widths from 320 to 1920 pixels with
reduced motion enabled.

#### Commit 4 verification

All 105 Python tests passed. Chrome, Edge and Firefox each passed 634
integration checks and 25 playback checks and loaded all 242 badges.
Tests compared rank changes with earlier tables, checked restored cups
and followed qualifiers and knockout winners without advancing play.
In Chrome, switching to reduced motion stopped the arrows immediately.
The bracket fit six widths from 320 to 1440 pixels.

#### Commit 5 verification

All 105 Python tests passed. Chrome, Edge and Firefox each passed 641
integration checks and 25 playback checks and loaded all 242 badges.
Checks covered the winning crest and record, keyboard focus, replaying
the final from an earlier bracket page and opening completed archives.
In Chrome, switching to reduced motion stopped the crest immediately.
A long team name and tied final fit at six widths from 320 to 1440 pixels.

#### Commit 6 verification

All 105 Python tests passed. Chrome, Edge and Firefox each passed 656
integration checks and 25 playback checks and loaded all 242 badges.
Chrome checks covered keyboard navigation, the accessibility tree,
forced colors and viewport sizes equivalent to 200% and 400% zoom.
The search border contrast against a light card increased from 1.7:1
to 3.9:1. Keyboard checks included reaching Upload image from a long list
and keeping playback controls visible in both cups at 320 by 256 pixels.
Initial screen reader feedback described the experience as somewhat
awkward. The automated checks cover the announcement text and when the
page updates it. Follow up on how the spoken feedback sounds in Narrator.

#### Commit 7 verification and performance

All 105 Python tests passed. Chrome, Edge and Firefox each passed 668
integration checks and 25 playback checks, and decoded all 242 badges
from the packaged site under a project subdirectory. File dialogs were simulated.

Each browser replayed six recorded plays at 0.5×, 1×, 2×, 4× and 8×
under both motion preferences. The tests checked each play, the clock
interval, the number of moving cues and the announcement text. All ten
runs produced the same final report. A separate Chrome check with the
real 8× clock finished a fresh match at a 375-pixel viewport width.
Replaying it with device-level reduced motion preserved the full report.

| Browser | 60 replay ticks | FIFA time | FIFA bytes | Canon time | Canon bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chrome | 348 ms | 745 ms | 22,430 | 298 ms | 22,893 |
| Edge | 360 ms | 609 ms | 22,476 | 347 ms | 23,122 |
| Firefox | 93 ms | 450 ms | 22,352 | 302 ms | 22,989 |

Replay callbacks averaged 1.6–6.0 ms per tick across the ten runs,
including synchronous layout work. The test clock skips the waits between
ticks. These averages exclude painting and can hide slower individual plays.

The World Cup columns cover a fresh 64-country draw through the final
in a running worker and the final summary size. All six times were higher
than the [Phase 6 samples](#commit-9-verification-and-performance).
The browsers ran concurrently and match lengths varied.

To investigate, a separate check ran one browser at a time with the
Phase 6 worker (`7238121`) and the current worker. Each ruleset had two
warm-up draws followed by six matched draws (test seeds 51–56), alternating
which worker ran first. The seeds applied only to temporary benchmark
copies. Normal matches still use fresh randomness.

| Browser | FIFA median, Phase 6 → 7 | Canon median, Phase 6 → 7 |
| --- | ---: | ---: |
| Chrome | 256 → 250 ms | 273 → 276 ms |
| Edge | 561.5 → 557 ms | 264 → 260 ms |
| Firefox | 378 → 400.5 ms | 216 → 205 ms |

Group and knockout results matched in all 36 measured pairs. The largest
median increase was 22.5 ms in Firefox under FIFA rules. The small sample
shows no consistent slowdown across browsers. Including previous ranks
added 826–874 bytes to each final summary.

### 8. Release · 2¾–5 hours

#### Planned commits

- [x] **1. Prepare the static release.** Check the ZIP contents, asset
  credits and runtime dependency. Verify startup, retries, repeat visits
  and updates under a project subdirectory.
- [x] **2. Automate regression checks.** Run the Python suite, package
  checks and browser tests in GitHub Actions.
- [x] **3. Prepare GitHub Pages deployment.** Add a manual workflow that
  runs checks on `main` and publishes that run's verified ZIP.
- [x] **4. Verify the hosted simulator.** Test the public link, startup,
  exhibitions, both cups, file transfers and mobile layouts.
- [x] **5. Document the release.** Add screenshots and release notes.
  Confirm the release tag before publishing it.

#### Commit 1 verification

All 106 Python tests passed. Headless Chrome, Edge and Firefox each
passed 672 integration checks and 25 playback checks against the ZIP
and loaded all 242 badges.

Chrome opened the packaged site under `/project/` with an empty cache,
then reused the application script on a repeat visit. After an engine-only
change, the same browser fetched the updated worker, scripts, styles,
manifest and Python files without a manual cache clear.

Separate Chrome checks interrupted seven requests in turn. The page
reloaded after a missing application script, badge script or stylesheet.
Retry recovered after restoring the worker, Pyodide download, engine
manifest or catalogue module. These checks used a local server.

#### Commit 2 verification

The [regression workflow](../.github/workflows/checks.yml) passed local
`actionlint` validation. All 106 Python tests passed. The new headless
runner tested one ZIP in Chrome, Edge and Firefox on Windows. Each
browser passed 25 playback checks and 672 integration checks and loaded
all 242 badges. A temporary ZIP missing `web/js/playback.js` failed the
playback check in Chrome.

The [first Ubuntu run](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/actions/runs/52531454366)
exposed an overflowing lineup toolbar in Chrome and Firefox. The editor
now lets the button labels wrap. Separate checks cover name field focus,
toolbar fit and larger labels at 320 pixels. Edge could not start with the
Ubuntu runner's sandbox configuration. Windows now runs Edge against the
same ZIP that Chrome and Firefox tested on Ubuntu.

The [next Actions run](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/actions/runs/52534911038)
passed both jobs and produced `quidditch-cup.zip`. All 106 Python tests
passed. Chrome, Firefox and Edge each passed 674 integration checks and
25 playback checks and loaded all 242 badges.

#### Commit 3 verification

Both workflows passed `actionlint`. A local dry run of the Pages extraction
and archive steps preserved all 298 files byte for byte. Removing either
HTML entry point, the engine manifest, `engine/__init__.py` or `.nojekyll`
caused staging to fail in five separate checks. Chrome followed the local
`/Quidditch_cup_simulation/` redirect, loaded both lineups and finished a match.

#### Commit 4 verification

The [first Pages deployment](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/actions/runs/52573807557)
published Version 2.0.0 (`86588bc`) from `main`. All 106 Python tests
passed. Chrome, Firefox and Edge each passed the packaged browser suites.

In a fresh Chrome profile, the public HTTPS link opened the simulator,
loaded 14 players and finished an exhibition at a 320-pixel viewport width.
The desktop revisit started successfully. All 14 engine files returned
HTTP 200. The local test pages ran against the hosted simulator and
passed 674 integration checks and 25 playback checks. All 242 badges
loaded. The integration checks covered both cups, archived replays and
file transfers with simulated file dialogs.

#### Commit 5 verification

The [quick start](../README.md) shows exhibition playback. The
[player manual](manual.md) illustrates the lineup editor, House Cup
results and World Cup bracket. The [GitHub release](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/releases/tag/v2.0.0)
tags the deployed commit `86588bc` as `v2.0.0`. Its browser ZIP matches
the 298-file archive verified by the publication workflow.

## Scope decisions to revisit

- Use explicit JSON exports to keep teams and tournaments across reloads.
  Automatic local saves remain a separate feature.
- Start with the existing cup formats. A custom tournament builder can
  follow once the House Cup and World Cup are reliable.
- Keep fresh randomness for new matches and reuse recorded events for
  replays. Use controlled random states only in tests.
