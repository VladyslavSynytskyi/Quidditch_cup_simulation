# Quidditch Cup Simulation

Play an exhibition match, run a House Cup or draw a World Cup with
16, 32 or 64 countries in the browser or on the command line.
Both interfaces use the same Python match engine.

See the [development roadmap](ROADMAP.md) for completed milestones and upcoming work.

## Features

- **Player and Team management** – Create teams manually or generate random ones.
- **Random match factors** – Weather, injuries, crowd support, referee bias, and more influence the outcome of matches.
- **Match simulation** – Play out a single match with detailed highlights and statistics.
- **Browser playback** – Watch a custom matchup, step through highlights, replay the recording or start a rematch.
- **Tournament files** – Save a House Cup or World Cup between games, resume it after a reload or reopen the final standings and replay any game.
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
Press Ctrl+C in the terminal to stop the server when you're done.
The match runs in a background worker in your browser using the same
engine as the CLI. The worker loads Pyodide from `cdn.jsdelivr.net`.
The browser may cache the download, but offline startup isn't guaranteed.

### If the simulator won't start

- **Page could not load** means a script or stylesheet may be missing.
  Check your connection and select **Reload page**.
- If **Background worker** fails, check that your browser allows workers.
  For a local copy, use the HTTP link above. Opening `index.html` directly
  from disk won't start the simulator.
- If **Python runtime** fails, check that your network allows downloads
  from `cdn.jsdelivr.net`, then select **Try again**.
- If **Match engine** fails, select **Try again**. If you're hosting the
  simulator, check that you served the entire project or extracted ZIP,
  including the Python files and team data outside `web/`.

If a running session is interrupted, **Start new session** clears the
current teams and tournaments. You can import previously exported files.
Export your progress between matches to keep it across restarts.

### Navigate the simulator

**Exhibition** opens with two random countries ready to play. Each has a
temporary lineup. [**Teams**](http://127.0.0.1:8000/web/#teams) opens
**My Teams**, which starts empty on every reload. Export the teams you
want to keep before closing or reloading the tab.

Use the header or your browser's Back and Forward buttons to switch views.
Leaving a live match or replay pauses it. Return to **Exhibition** or **Cups** and
select **Resume** to continue. Navigation keeps your matchup, report tab,
highlight filter and directory search in the current session.

### Motion preferences

Open **Preferences** using the sliders icon beside **Match rules**.
**Follow device** is the default and responds to changes in your device's
reduced motion setting. **Always reduce motion** keeps the loading indicator
still and makes control changes instant. Both options leave match timing,
playback speed and highlights unchanged.

The browser remembers this preference locally if storage is available.
If storage is blocked, the setting works until you reload. Teams and cups
still need to be exported to keep them across sessions.

When a cup ends, gold laurels frame the winning team's crest. The crest
rises slightly once, unless reduced motion is on. Reopening completed
results or returning from a replay keeps the banner still.

### Follow a match with a screen reader

Exhibition and both cup viewers announce the teams at kickoff and the
result at full time. At 0.5× and 1×, each play gets one polite update
with the match minute and commentary. Scoring plays include the new score.
At faster speeds, automatic play announcements pause. Use **Pause** to
hear the current score or **Next highlight** to hear the selected play
and score at your own pace.

### Draw a World Cup

1. Open [**Cups**](http://127.0.0.1:8000/web/#cups) and choose **World Cup**.
   You can switch between both cups without losing either draw or match results.
2. Select 16, 32 or 64 countries. **FIFA** sends the top two from each
   group into the knockouts. **Canon** advances group winners only and
   limits group games to 240 minutes. Expand the rules for bonuses and tie-breaks.
3. Choose **Use My Teams** or **Temporary teams**, then **Draw groups**.
   Countries are selected by continent with population weighting.
   Every country starts with a fresh lineup. Use the group filter to
   focus on four teams at a time.
4. Expand a country to see its players and select **Edit lineup** to
   change names, skills or its badge. In **Use My Teams** mode, choose
   **Use saved lineup** to link an existing team, or **Save to My Teams**
   in the editor to share a new one. Linked edits apply everywhere.
   **Redraw groups** replaces the draw and cup-only edits. Saved changes stay.
5. **Start cup** fixes the lineups and locks each linked country until the
   cup finishes or you abandon it.

### Play the group stage

The banner shows the next match. Use the group menu or arrows to browse
standings and all six fixtures in each group. Browsing keeps the playing
order unchanged. **Go to Group** returns to the current group.

| Control | Where play stops |
| --- | --- |
| **Watch next** | At full time, with the match report open. Choose **Back to cup** to see the updated table. |
| **Simulate next** | After the match in the banner. |
| **Finish group** | After the numbered group's sixth match. Its final table stays visible. |
| **Finish group stage** | Before the first knockout match. In the last group, **Finish group** does the same job. |
| **Finish cup** | After the final. The champion and completed bracket appear together. |

**Record** shows matches played, wins, draws, losses, score difference
and group points. **Tie-breaks** shows points scored and conceded. Canon
also ranks tied teams by most Snitches caught, then fewest total minutes
spent catching them. Both formats use score difference, points scored
and finally draw order to settle remaining ties.

From the second match in each group, arrows show how many places a team
rose or fell in the latest match. Even after simulating several matches
or importing a cup, the comparison covers just that group's last fixture.

Gold **Provisional** rows above the dashed line show who would advance.
After six games, green **Qualified** rows confirm the top two under FIFA
or the group winner under Canon. Once all groups finish, select
**Qualified →** to find that country in the opening knockout round.

### Follow the knockouts

The bracket opens when all groups finish. Select **Group stage** to revisit
the tables and **Knockouts** to return. The next match has a gold outline.
A check mark identifies each winner. If scores are level, the team that
caught the Snitch advances.

Select **→ Match** and its number to follow a winner to the next round,
even while the other slot is undecided. On wider screens, green lines
trace winners across up to three rounds. On a phone, choose one round at
a time. Use the arrows to page through larger rounds. Browsing leaves the
next fixture unchanged. After a simulation the bracket returns to the
next scheduled match.

**Simulate next** plays one game. **Finish round** plays the remaining
games in that round after confirmation, then stops before the next round.
**Simulate final** reveals the champion, final score and tournament record.
That record counts a knockout decided by the Snitch as a win for the
advancing team. Choose **Replay final** on the champion banner from any
group or bracket page. **Back to cup** returns to the same page.
**New World Cup** asks before clearing results. Saved teams and the
House Cup stay intact.

### Watch and replay World Cup matches

Choose **Watch next** or **Watch final** to follow the match in the same
viewer as Exhibition. Pause, change speed, step to the next highlight or
skip to the end. Switching to another tab in the simulator or to the
House Cup pauses playback. Return and choose **Resume** to continue.

The table, bracket and champion update only at full time. If a Canon
group match reaches 240 minutes without a catch, the score decides the
result, including a possible draw. A tied knockout names the team that
caught the Snitch as the winner.

Choose **Replay** (↻) on a completed fixture in a group or the bracket.
Replays use the original players, badges, events and statistics, even
after a linked team changes. **Back to cup** returns to the same fixture
at any point during a replay. Replaying a game leaves the cup unchanged.

Before reloading the browser, choose **Export tournament** to keep your
progress. You can [resume a saved cup](#save-or-resume-a-tournament)
from World Cup setup or the cup overview.

### Play a House Cup

Open [**Cups**](http://127.0.0.1:8000/web/#cups) to set up the four houses.

- **Use My Teams** selects available saved houses by default. Uncheck any
  you want to generate afresh. You can also start with no saved houses.
- **Temporary teams** generates four independent lineups. Edits stay in
  this cup, even if a house with the same name is saved or playing.

Select **Prepare lineups** to see all four badges, players and team
ratings. **Edit lineup** lets you change names, skills and artwork.
**Apply to cup** keeps edits private. In **Use My Teams**, you can also
select **Save to My Teams** to link a new lineup. Confirm before replacing
an existing team. Linked edits update My Teams and any matching Exhibition
lineup. Removing or renaming a linked house leaves a slot to fill in Cups.

**Start cup** fixes the four lineups. Linked houses can still play an
exhibition, but their lineups and badges stay locked in every view until
the tournament ends. Finish any exhibition or replay involving a linked
house before kickoff. Unrelated teams remain editable.

Choose how to play each fixture.

- **Watch next** opens the match in Cups. Adjust the speed, filter highlights
  or use **Next highlight** to step through the action. Switching to Teams
  or Exhibition pauses the match. Select **Resume** when you return.
  The schedule and standings record the result at full time or when you
  choose **Skip to end**. Review the report, then select **Back to cup**.
- **Simulate next** gives you the result and updated standings immediately.
- **Finish cup** simulates all remaining matches and reveals the champion
  after you confirm. It appears when at least two fixtures remain.

Starting with the second game, arrows show how many places each house
moved in the most recent fixture. In both cups, **Simulate next** gives
these arrows a brief movement. With reduced motion they stay still.

Each house plays the other three once. A win earns one point, a draw
earns half a point and a loss earns zero. The highest total after six
games wins the cup. Ties are settled by score difference, then total
points scored. Houses still tied keep their original order of Gryffindor,
Slytherin, Hufflepuff and Ravenclaw. **View cup lineups** shows the original
players and badges even after the sixth game releases the cup locks.

Use **Replay** beside any completed fixture in the schedule, even before
the cup ends. A replay uses the original players, badges, conditions and
events. It leaves the standings and team locks unchanged. Select **Back
to cup** at any point to return to the same fixture in the schedule.

The champion banner shows wins, draws, losses, standings points and
total scores for and against. Select **View standings** to jump to the
final table and the schedule with all six replays.

Select **New cup** to return to setup. Like **Change setup** before kickoff
and **Abandon cup** between matches, this asks for confirmation before
discarding the cup and its replays. My Teams and Exhibition stay intact.
Reloading the browser clears the session.

### Save or resume a tournament

1. Select **Export tournament** on the cup dashboard before the first
   fixture, between games or after the final. During a match, finish it
   or choose **Skip to end** and then **Back to cup**. Leave a replay with
   **Back to cup** whenever you like.
2. Name the JSON file. **Save as…** opens the browser's file picker where
   supported. With **Download JSON**, the browser's download settings
   determine the destination. The file includes lineups, badges, standings,
   schedule, conditions, statistics and every completed replay. A World Cup
   also keeps its rules, draw and knockout bracket.
3. Open **Cups**, choose **House Cup** or **World Cup** to match your file,
   then select **Import tournament**. Review the teams, standings, match
   count and next fixture or champion.
4. Choose **Continue cup** or **Open results**. If a tournament of that
   format is already open, confirm replacement first. Cancelling leaves
   both tournaments intact.

**Every team starts unchecked on import.** Unchecked lineups stay private
to the cup, even when My Teams has a team with the same name. You can save
teams originally created as temporary, including from a completed cup.

The World Cup preview lists countries by group, in standings order.
Search for a country to narrow the list. **Select shown** and **Clear shown**
affect only the visible countries. Clear the search to review all selections
or use **Select all** to choose every available country.

| What the preview shows | What happens if you check the box |
| --- | --- |
| **Save to My Teams** | Add the file's lineup and badge to My Teams. |
| **Replace saved lineup** | Overwrite the saved team with the file's copy after confirmation. |
| **Link matching saved lineup** or **Use matching saved lineup** | Reuse the identical saved players and badge. |
| **In play · Locked** | The box is disabled. The cup uses its own copy. |

An unfinished cup locks checked teams until it ends, is abandoned or
is replaced. A completed cup adds no locks. Its recordings keep the
original lineups even if you later edit a saved team. The preview asks
for confirmation if a change will update Exhibition and clear its report.

Import the same file again to restart from that point. A file saved after
three games resumes at match four. Past games replay exactly, and future
games use fresh randomness. Tournament files are limited to 64 MB.

### Use the keyboard

- Press **Tab** or **Shift+Tab** to move between controls. Press **Enter**
  to activate a focused button and **Space** to toggle a team checkbox.
- In the Teams directory or either picker, type a name or country code.
  **Enter** opens or selects an exact match or the only result.
  **Down Arrow** moves focus to the first available result. Use the
  **arrow keys** to browse the grid and **Home** or **End** to jump to
  the first or last available option. **Up Arrow** from the first row
  returns to search. **Tab** leaves the results in one step, so you can
  reach **Use default** and **Upload image** in the badge picker.
- In a World Cup import, **Down Arrow** from the search box focuses the
  first available country in the filtered list. To bypass the checkboxes,
  **Tab** to **Skip country list** and press **Enter**. This keeps your
  selections and moves to the confirmation or import button.
- When browsing groups, reaching the first or last group with an arrow
  button moves focus to the group menu. At the ends of a knockout round,
  focus moves to the available paging button. Leaving a replay returns
  you to its fixture.
- Press **Escape** to close the current dialog. Closing the badge chooser
  keeps the lineup draft open. Closing the lineup editor discards unsaved
  changes.

### Choose teams

Select **Change team** on either side. Search by name or enter a three-letter
country code such as `JPN` and press Enter. **My Teams** lists your saved
teams. **Countries** and **Houses** offer the remaining built-in names.
Saving a country or house moves its name to My Teams, even if you changed
its badge. **All teams** includes each name once.

**Random team** picks a replacement from the current search and filter.
**Random matchup** picks two new teams before kickoff or at full time.
You can review both lineups before starting the match.

A temporary team keeps its skills, names and badge through rematches and
changes to the opponent. Replacing that team discards its temporary lineup.
Picking it again generates fresh skills unless you saved it to My Teams.

### Create and edit teams

In **Teams**, choose **Create team** to start with random skills. Enter a
new club name or type a country, house or existing team name. The preview
uses the matching team's current badge until you choose another. An unused
country or house starts with its original artwork.

If the name already has a saved or temporary lineup, the editor shows
which views will change. Select **Review replacement** and **Replace team**
to overwrite that lineup, or **Go back** to keep editing the draft.
To start with the existing players instead, open the team's card directly.
**Save to My Teams** keeps a team for the session.

In **Exhibition**, select **Edit lineup** in the header of either starting lineup card.
Enter optional names and adjust skills from 1 to 10.
Leave a name blank to use the position.

The **team rating** ranges from 10 to 100 and updates as you move the sliders.
Add the skills of the three Chasers, two Beaters and Keeper, then add four
times the Seeker's skill. For example, six players at 5 and a Seeker at 8
give a rating of 62. The simulation still uses the individual player skills.

- **Random skills** keeps the names you entered and rerolls the skills.
- **Change badge** lets you search all 237 country flags and four house
  emblems by name or country code. Any number of teams can share a badge.
  **Upload image** accepts a local PNG, JPEG or WebP up to 5 MB and crops
  the centre square to fit the shield. **Use default** restores the original
  flag or house emblem, or the neutral shield for a custom club. Close the
  chooser to keep the current badge.
- **Clear names** removes all custom names from the draft and keeps the skills.
- **Reset** restores the lineup you started editing. **Cancel** discards
  the draft and closes the editor.
- For a temporary exhibition team, choose **Apply to match** to keep the
  edits until you switch teams, or **Save to My Teams** to keep the roster
  and badge for the session.
- For a saved team, **Save changes** updates the same roster everywhere.
  The editor warns you when a change also affects the current exhibition.

During an exhibition or its replay, including pauses, both participants are locked.
Finish playback to edit, save, import or export either one. You can still
manage unrelated teams. At full time, open **Lineups** to edit either side.

### Rename or remove a saved team

Open a saved team in **Teams** or select **Edit lineup** in Exhibition.
Choose **Rename**, enter the new name and select **Save changes**. The
team keeps its players, skills and place in the exhibition. You can use
an available country or house name. A name with another saved or selected
lineup is unavailable for renaming. Use **Create team** to deliberately
replace a lineup instead.

Renaming a country or house releases its original name and artwork for
use again. For example, renaming Denmark to Sky Riders puts Denmark back
under **Countries**. Sky Riders keeps the Danish flag until you change it.
If you adopt another built-in name, its default badge appears unless you
already chose an emblem or uploaded an image.

Choose **Remove** to review the change, then **Remove team** to confirm.
Removal affects this session only. Previously exported files stay intact.

| Team being removed | What happens in Exhibition |
| --- | --- |
| A selected country or house | The same side gets its original badge and a fresh temporary lineup. |
| A selected custom club | Choose another team in the confirmation dialog. The opponent keeps its lineup. |
| Any other team | The matchup, report and replay stay available. |

### Import and export teams

Files are processed locally. Use **Teams** to manage the collection or
use the shortcuts beside **Starting lineups** and in the full-time
**Lineups** tab to work with the current matchup.

Both import previews start with every team checked. Uncheck any teams
you want to skip, or choose **Clear all** and check just the teams you
want. **Select all** restores the full selection. The count, lineup
warnings and side choice update as you go.

| Action | What happens |
| --- | --- |
| **Teams → Import** | Add the selected teams to My Teams. For saved names, **Keep existing** is the default. Choose **Replace existing** to overwrite only checked matches. An imported name matching a temporary side replaces it with the saved team. |
| **Teams → Export** | All unlocked saved teams start selected. Uncheck any you want to leave out. |
| **Exhibition → Import** | Save the selected teams to My Teams, replacing matching names. Choose home or away for a single selection. With two or more selected, the first two in file order play. |
| **Exhibition → Export** | Save one or both selected teams to a file, including temporary teams. Exporting alone leaves My Teams unchanged. |

Team files can be up to 64 MB. If a large collection of custom images
exceeds that limit, export smaller groups. Try the repository's `DenSKo.json`
or a file saved by the CLI. In **Teams**, uncheck locked participants to
import the others during a match. Cancelling or loading an invalid file leaves
the matchup and collection intact.

When exporting, enter a file name. **Save as…** opens a dialog to choose
the folder and confirm the name. If your browser offers **Download JSON**
instead, its download settings determine where the file goes. The simulator
adds `.json` if needed.

The file is a JSON list of teams. Each needs a unique name and seven
players with the usual positions and whole-number skills from 1 to 10.
Team and player names can contain up to 60 characters. The optional
`badge` field stores a bundled badge ID such as `country:DNK` or
`house:ravenclaw`, or a 192 × 192 PNG data URL for an upload. Unknown
IDs and external links are rejected. The CLI can load exported rosters,
but saving them again in the CLI drops badge overrides.

### Try a custom matchup

1. In **Teams**, use **Create team** twice. Give each club a unique name,
   name its Seeker, adjust the sliders and optionally upload a badge.
   Select **Save to My Teams** for each club.
2. In **Exhibition**, open **Change team** and choose **My Teams** to
   select your clubs for the two sides.
3. Choose **Simulate match**, pause and open **Lineups** to check the
   starting players. **Conditions** lists temporary match effects. These
   leave the saved skills unchanged.
4. Return to **Overview**, select **Scoring plays** and use **Next highlight**
   to step through the score. The final highlight names the Seeker who
   caught the Snitch if you gave them a name. The final score decides the
   winner, even if the other team caught the Snitch.
5. At full time, open **Lineups** and choose **Export**. Leave both teams
   checked and save the file. This keeps the home and away order, players,
   skills and badges. The match recording stays in the current tab.
6. To restore the matchup after reloading, choose **Import** beside
   **Starting lineups** in Exhibition. Open the saved file, leave both
   teams checked and confirm. Both clubs return to My Teams and are ready
   for a new simulation. To load your collection without choosing a new
   matchup, use **Teams → Import** instead.

### Play a match

Compare the starting lineups, then select
**Simulate match**. The clock, score, statistics and highlights update as
each recorded event plays. Choose 0.5×, 1×, 2×, 4× or 8×. The default
1× shows about one match minute per second. Long breaks are shortened.

The stadium starts under a starry sky. At kickoff, the sky and the label
beside the clock show the recorded weather. Sunny, cloudy, rainy, windy and
foggy matches each have their own still background. Open **Conditions**
to see how the weather affects play. Replays use the same weather, including
matches in imported cups. If a recording has no recognizable weather,
the starry sky stays in place.

In Exhibition and both cups, a label beneath the crest identifies the
latest goal, save, penalty or Snitch catch. A saved penalty marks the
defending side. Gold highlights the score that just changed. The Snitch
label stays with the catcher even if the other team wins.

At 0.5×, 1× and 2×, the scoring number or save label settles into place
over 300 milliseconds. At 4× and 8×, with reduced motion, or when jumping
to a highlight or the end, the same information appears instantly.

New highlights appear at the bottom of the list. Use **Next highlight**
to jump to the next event matching the current filter. Pause first to step
through plays at your own pace. The score and statistics include every
play, even those hidden by a filter. **Skip to end** opens the final report.

During playback, including pauses and replays, you can review **Conditions**
and **Lineups**. At full time, the exhibition releases its locks. Any
teams linked to an active tournament stay locked until their cup ends.
Penalty commentary names the Chaser who scored or the Keeper who saved
the shot. Regular goals and saves count toward the team.

| At full time | What happens |
| --- | --- |
| **Replay** | Starts the same recording at 0–0 with the original conditions, events and result. |
| **Rematch** | Runs a fresh simulation with the same teams, players, base skills and badges. The new recording replaces the previous one. |
| **Change team** or **Random matchup** | Clears the report and replay when you select a new fixture. Only saved teams bring back their previous lineups and badges after a switch. |
| **Apply to match**, **Save to My Teams**, **Save changes** or **Import** | Applying changes to either side, promoting a temporary participant to My Teams or importing into Exhibition clears the report and replay. |
| Rename or remove a participant | Confirming the change clears the report and replay. |
| Manage other teams in **Teams** | Keeps the fixture, report and replay available. |
| **Export**, cancel or save an unchanged lineup | Keeps the report and replay available. |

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

For a World Cup, enter `16`, `32` or `64` teams, then type `fifa` or
`canon` to choose the group stage rules.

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
ZIP does not publish it. Visitors to a hosted copy don't need to install
Python. The only external runtime download is
[Pyodide v314.0.8](https://cdn.jsdelivr.net/pyodide/v314.0.8/full/).

The packager derives a shared version from the contents of the release.
Once the browser gets the updated HTML, it requests the matching scripts,
styles, artwork, engine and data, even if only a Python file changed.
Deploy the whole build together and allow the browser to recheck the HTML
on each visit. Rebuilding unchanged sources keeps the same version.

### Publish to GitHub Pages

Publishing is manual. Pushing a commit or merging a pull request runs
regression checks and leaves the public site unchanged.

1. Once [Publish simulator](.github/workflows/pages.yml) is on the default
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

## Run the tests

From the repository root, run the Python suite. It runs the packaged
engine in isolation and checks all 64 ways to watch or simulate six
House Cup games. Each combination includes a save and restore after
game three and must match an uninterrupted cup with the same random draws.
For World Cups, the suite compares all three sizes under both rulesets
against native Python. It restores checkpoints at kickoff, during groups,
during knockouts and after the final, then compares them with uninterrupted
play using the same random draws. An isolated process runs the packaged
engine for all six formats and compares every recorded event, condition
and statistic across 414 fixtures with native Python. The fixed seed is
for tests only.

```bash
python -m unittest discover -v
```

With the local server running from the repository root, open each test page
and look for **All checks passed**.

- [Playback tests](http://127.0.0.1:8000/tests/playback.html) check the clock,
  speeds, event order, filters and playback controls without downloading Pyodide.
- [Browser integration tests](http://127.0.0.1:8000/tests/browser.html) simulate
  startup failures and retry with the real worker. They check team management,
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

The integration page also replays the same six highlights at all five
speeds with **Follow device** and **Always reduce motion**. It checks each
score, cue and screen reader update, compares the full reports and restores
the original preference. If the device already reduces motion, both
settings keep the cues still.

The **BENCH** lines measure two parts of the simulator.

- **Replay** adds up the time spent processing 60 clock ticks across the
  ten runs, including synchronous updates to the scoreboard, statistics
  and highlights. The test drives the clock directly. The measurement
  excludes timer waits and browser painting.
- **World Cup** measures each 64-country draw through the final in a
  running worker and reports the final summary size in UTF-8 bytes.
  Startup, screen rendering and exported recordings are outside this
  measurement.

See the [Phase 7 results](ROADMAP.md#commit-7-verification-and-performance)
for the browser comparison.

Open the [badge gallery](http://127.0.0.1:8000/tests/badges.html) to inspect
the four house emblems, the custom team shield and every country badge.
The gallery checks that the browser can decode each image.

### Automated release checks

The [regression workflow](.github/workflows/checks.yml) runs on pushes,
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
- `tools/check_web.py` – Runs the browser checks against the built archive.
- `tests/` – Python suite and browser test pages.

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

### Badge artwork

All 237 countries and territories use the same shield frame and local flags from
[flag-icons 7.10.0](https://github.com/lipis/flag-icons)
under its [MIT license](web/assets/flags/LICENSE.txt). The ZIP includes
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

### World Cup commands in the browser worker

The World Cup screen requests a draft with `type: "world-cup"`,
`action: "setup"`, a `size` of
16, 32 or 64, `rules` set to `"fifa"` or `"canon"` and a lineup `mode`.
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
| `choose` | Send a drawn country's `id` and `source`. Use `"linked"` for its saved team or `"private"` for a fresh lineup. |
| `edit` | Send `id`, seven `players` and a `badge` (bundled ID, PNG or null). Use `save: true` to save a private team. Replacing an existing lineup requires its ID as `replaceId`. |
| `redraw` | Send `confirmed: true` to draw new groups under the same settings. Use the new `cupId` from the response. |
| `start` | Freeze this draft and lock its linked teams until the final or abandonment. |
| `discard` | Close the draft. House Cup and Exhibition locks stay in effect. |

Include the returned `cupId` on draft commands. To skip the draft entirely,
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

World Cup files use `type: "quidditch-tournament"`, `version: 1` and
`format: "world-cup"`. The file records the size, rules, original lineup
mode, players and badges. The order of `lineups` gives the draw, with four
countries per group. The `results` array holds completed recordings in
fixture order. Session IDs, locks and random generator state stay out of
the file.

The worker checks the countries and continent allocation, validates each
recording, then rebuilds the group tables, qualifiers, knockout fixtures
and champion. A mismatch with the saved progress returns `fileError` on
preview or restore and leaves the current cup and My Teams unchanged.
Reopening the same checkpoint restores the same completed matches.
Unplayed fixtures use fresh randomness.

Use the preview's `linkOptions` to choose which countries to include in
the optional `links` object. The choices work like the House Cup options
below. Omitted teams stay private. Selected teams stay locked until the
final. Opening a completed tournament adds no locks.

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

## Saving and Loading Teams

Teams can be saved to a JSON file for reuse:

1. Choose **Save teams to file** and provide a filename (e.g., `teams.json`).
2. Later, choose **Load teams from file** to restore them.

## License

This project is provided for educational purposes. No official affiliation with the Harry Potter franchise is intended.
