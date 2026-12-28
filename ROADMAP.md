# Browser simulator roadmap

**Phase 4 is complete. Phase 5, the House Cup, is next.** Update the
checklist in the same commit as each completed milestone.
The original plan grouped work by feature. We built a playable exhibition
match first, so the development phase numbers differ from the original ones.

## What shipped on the browser branch

| Original objective | Progress | Remaining work |
| --- | --- | --- |
| 1. Engine refactoring | Complete | Keep the CLI and browser on the same Python rules. |
| 2. Browser integration | Complete | Extend the existing Pyodide worker for cups. |
| 3. Visual foundation | In place | Exhibition and Teams share responsive navigation. Add Cups when playable. |
| 4. Match simulator | Complete for exhibitions | Reuse playback for tournament fixtures. |
| 5. Team manager | Complete for exhibitions | Reuse saved teams and badges in cup setup. |
| 6. Tournament interface | Engine ready | Connect tournament progression to the worker and build the browser screens. |
| 7. Visual polish | Partial | The pitch, shields and theme exist. Add tournament presentation and final accessibility polish. |
| 8. Testing and release | Partial | Python tests, browser checks and a static ZIP exist. Verify the hosted build and publish when approved. |

Development phase 1 covered the engine. Phase 2 delivered the browser runtime
and playable exhibition. Phase 3 added team selection, random matchups,
lineup editing, custom badges, team files and playback integration (`0763ba2`).
Phase 4 added navigation and My Teams, with shared rosters, selective imports
and exports, and a tested way to restore a matchup after reloading.

## Phase 4 and upcoming phases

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

### 5. House Cup · 5–8 hours

Use the four houses and six scheduled matches to prove tournament playback
and standings before adding knockout rounds.

- Include `engine/tournaments.py` in `web/engine-files.json`. Expose the
  tournament through the existing worker. Start with a snapshot of the
  chosen house lineups and badges so later edits cannot change a cup.
- Show fixtures, standings and the next match. Offer **Watch next**,
  **Simulate next** and **Finish cup**. Use the existing player for
  recorded matches, with a way back to the cup.
- Count each result once. While watching, reveal updated standings only
  after full time or skipping to the end. Replaying a fixture never advances
  the schedule. Keep **Rematch** exclusive to exhibitions.

Done when all six games can be watched or simulated in any combination,
each result can be replayed, and the champion agrees with the engine.

### 6. World Cup · 8–14 hours

- Add 16, 32 and 64 teams, the existing weighted country draw and the two
  scoring systems. Show the qualification rules before kickoff.
- Build group tables, qualification indicators, a mobile-friendly knockout
  bracket and a champion view. Support advancing a fixture, group, stage
  or entire cup using the existing Python tournament methods.
- Send summaries to the page and request individual recordings on demand.
  Measure a full 64-team cup before deciding whether more optimization is needed.

Done when all sizes and both rulesets complete in the browser, including
timed group games, tie-breaks and replays, with the same results as Python
for the same draw and random state.

### 7. Visual polish and accessibility · 3–6 hours

Add focused scoring feedback, bracket progression and champion celebrations.
Keep reduced motion, legibility, keyboard navigation and small screens in
scope throughout development. Recheck them across all modes here.

### 8. Release · 2–4 hours

Run the Python suite, playback tests, browser integration checks and badge
gallery against the release build. Verify a cold start, repeat visits and
worker paths under the project subdirectory. Publish the static build to
GitHub Pages with approval, then verify the public link and update the README.
A preview deployment can happen earlier if sharing a link becomes a priority.

## Scope decisions to revisit

- JSON files remain the way to keep teams across reloads. Automatic local
  saves and resuming a tournament after closing the browser are separate
  features. A tournament snapshot currently supports display and replay,
  and restoring a live tournament would need additional engine work.
- Start with the existing cup formats. A custom tournament builder can
  follow once the House Cup and World Cup are reliable.
- Keep fresh randomness for new matches and reuse recorded events for
  replays. Use controlled random states only in tests.
