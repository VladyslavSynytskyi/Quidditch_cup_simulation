# Player manual

[Open the simulator](https://vladyslavsynytskyi.github.io/Quidditch_cup_simulation/) · [Quick start](../README.md)

Choose **Simulate match** to watch two random countries play. To pick
your own matchup, select **Change team** below either crest first.

**Export before you reload.** My Teams and tournament progress last for
the current tab. [Export teams](#import-and-export-teams) to keep your
rosters or [export a tournament](#save-or-resume-a-tournament) to keep
its schedule, results and replays.

| I want to… | Go to |
| --- | --- |
| Watch an exhibition | [Choose teams](#choose-teams) · [Playback and replays](#play-a-match) |
| Manage a roster | [Edit a lineup](#create-and-edit-teams) · [Rename or remove a team](#rename-or-remove-a-saved-team) · [Team files](#import-and-export-teams) |
| Run a cup | [House Cup](#play-a-house-cup) · [World Cup](#draw-a-world-cup) · [Knockouts](#follow-the-knockouts) · [Resume a cup](#save-or-resume-a-tournament) |
| Adjust controls | [Keyboard](#use-the-keyboard) · [Confirmation prompts](#confirmation-prompts) · [Motion](#motion-preferences) · [Screen reader](#follow-a-match-with-a-screen-reader) |
| Run the simulator on my computer | [Command line](#command-line) · [Local browser](development.md#run-locally) · [Startup help](#startup-help) |

## Exhibition

### Navigate the simulator

**Exhibition** opens with two random countries ready to play. Each has a
temporary lineup. [**Teams**](https://vladyslavsynytskyi.github.io/Quidditch_cup_simulation/web/#teams) opens
**My Teams**, which starts empty on every reload. Export the teams you
want to keep before closing or reloading the tab.

Use the header or your browser's Back and Forward buttons to switch views.
Leaving a live match or replay pauses it. Return to **Exhibition** or **Cups** and
select **Resume** to continue. Navigation keeps your matchup, report tab,
highlight filter and directory search in the current session.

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

### Play a match

Compare the starting lineups, then select **Simulate match**.
The clock, score, statistics and highlights update as
each recorded event plays. Choose 0.5×, 1×, 2×, 4× or 8×. The default
1× shows about one match minute per second. Long breaks are shortened.

The stadium starts under a starry sky. At kickoff, the sky and the label
beside the clock show the recorded weather. Sunny, cloudy, rainy, windy and
foggy matches each have their own still background. Open **Conditions**
to see how weather, crowd support, injuries and referee bias affect play.
Replays use the same weather, including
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

## My Teams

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

<details>
<summary>See the lineup editor</summary>

![Denmark's seven skill sliders and optional player names. The rating is 58, with options to apply the lineup to the match or save it to My Teams.](screenshots/lineup.png)

</details>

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

To try **Teams → Import**, download [DenSKo.json](../DenSKo.json) for
Denmark and South Korea or [European-Clubs-16.json](../European-Clubs-16.json)
for 16 fictional clubs. On GitHub, choose **Download raw file**. You can
also import a team file saved by the CLI.

Team files can be up to 64 MB. If a large collection of custom images
exceeds that limit, export smaller groups. In **Teams**, uncheck locked participants to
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

## Cups

### Play a House Cup

Open [**Cups**](https://vladyslavsynytskyi.github.io/Quidditch_cup_simulation/web/#cups) to set up the four houses.

<details>
<summary>See the House Cup standings and replay controls</summary>

![Gryffindor finishes first with three wins. The schedule lists all six results with a Replay button for each match.](screenshots/house-cup.png)

</details>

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
- **Finish cup** simulates all remaining matches and reveals the champion.
  It appears when at least two fixtures remain and asks for
  [confirmation](#confirmation-prompts) by default.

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

Before kickoff, **Change setup** returns to the cup options and discards
cup-only edits. You can [skip this prompt](#confirmation-prompts).
After kickoff, **Abandon cup** and **New cup** always ask before clearing
the cup and its replays. My Teams and Exhibition stay intact.
Reloading the browser clears the session.

### Draw a World Cup

1. Open [**Cups**](https://vladyslavsynytskyi.github.io/Quidditch_cup_simulation/web/#cups) and choose **World Cup**.
   You can switch between both cups without losing either draw or match results.
2. Select 16, 32 or 64 countries. **Standard** sends the top two from each
   group into the knockouts. **Canon** advances group winners only and
   limits group games to 240 minutes. Expand the rules for bonuses and tie-breaks.
3. Choose **Use My Teams** or **Temporary teams**, then **Draw groups**.
   Countries are selected by continent with population weighting.
   Every country starts with a fresh lineup. Use the group filter to
   focus on four teams at a time.
4. Select **⇄** beside a team. Search by name or country code. Choose a
   team already in the draw to swap positions, keeping both lineups and
   badges. **Random team** picks an unused team from the current results.
5. In **Temporary teams**, pick any country or house with fresh players
   and its standard badge. In **Use My Teams**, you can also pick any saved
   team, including custom clubs. A saved team appears once, under **My Teams**.
   Selecting it links its players and badge.
6. Expand a team and select **Edit lineup** to change names, skills or its
   badge. In **Use My Teams**, choose **Use saved lineup** to link a drawn
   country or **Save to My Teams** to share a new lineup. Edits to linked
   teams also update Exhibition and any other cup draft using them.
7. Fill every position and select **Start cup**. This fixes the lineups
   and locks linked teams. A saved house can play in both cups at once.
   You can edit it again once both cups finish or you abandon them.

### Customise the draw

To build a cup from scratch, select **Clear all groups**, then **Choose team**
in any empty position. Picking a team already in the draw lets you move it
with its lineup and badge. Its old position becomes empty.
To build a single group, find it with the group filter and select
**Clear group**. You can fill just those four positions by hand.
A team name can appear only once across the whole cup.

| Control | Effect |
| --- | --- |
| **Clear group** | Empty only the four positions in that group. |
| **Randomise** | Replace the entire group with four countries outside the current draw. |
| **Fill empty slots** | Fill gaps across all groups, including hidden ones. Keep every occupied position and lineup. |
| **Clear all groups** | Empty every group and reset the group filter. |
| **Redraw all** | Generate a new draw and fresh lineups under the same settings. |

**Randomise**, **Fill empty slots** and **Redraw all** draw countries with
fresh lineups. In **Use My Teams**, you can link saved lineups afterwards.
Clearing or replacing a team discards its
cup-only edits and leaves **My Teams** unchanged.

### Play the group stage

The banner shows the next match. Use the group menu or arrows to browse
standings and all six fixtures in each group. Browsing keeps the playing
order unchanged. **Go to Group** returns to the current group.

Below the fixtures, **Team comparison** shows the four teams in standings
order. Read across each team to compare its three Chasers, two Beaters,
Keeper and Seeker. Each skill ranges from 1 to 10. The rating adds the
six other skills to four times the Seeker's skill, for a total of 10–100.
The comparison uses the lineups from kickoff, even when you reopen a cup.

<details>
<summary>See a group with two countries, a house and a custom club</summary>

![Brazil and Japan lead Group 1 after two games. The comparison below the fixtures shows skills and ratings for Brazil, Japan, Harbour Owls and Ravenclaw.](screenshots/custom-cup.png)

</details>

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
After six games, green **Qualified** rows confirm the top two under Standard
or the group winner under Canon. Once all groups finish, select
**Qualified →** to find that team in the opening knockout round.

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

Below the bracket, compare the skills and ratings of **all remaining
teams** across every page. **Bracket order** pairs opponents and highlights
the next match in gold. A winner waiting for an opponent shows which
match will decide their pairing. Once both winners are known, they appear
together under their new match number.

Use **Sort by** to switch to **Highest rating** or **Name (A–Z)**. The
highlight follows the next two opponents in either order. Sorting only
changes the comparison. The group tables and bracket keep their order.
After the final, only the champion's lineup remains in the comparison.

**Simulate next** plays one game. **Finish round** plays the remaining
games in that round, then stops before the next round.
**Simulate final** reveals the champion, final score and tournament record.
That record counts a knockout decided by the Snitch as a win for the
advancing team. Choose **Replay final** on the champion banner from any
group or bracket page. **Back to cup** returns to the same page.
**New World Cup** asks before clearing results. Saved teams and the
House Cup stay intact.

<details>
<summary>See a completed World Cup bracket</summary>

![The quarterfinals, semifinals and final of a 16-country World Cup. DR Congo beats Puerto Rico 150–10 in the final.](screenshots/world-cup.png)

</details>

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

### Save or resume a tournament

To try a tournament straight away, download
[European-Clubs-Cup.json](../European-Clubs-Cup.json) and go to step 3.
Choose **World Cup**. All 16 clubs are already in four groups, with
Copenhagen Comets facing Stockholm Snowhawks first. The cup includes
every lineup, so you can skip the separate team import.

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

The World Cup preview lists teams by group, in standings order. For a
custom draw, it also counts the countries, houses and clubs. You can
still open automatic draws saved with Version 2.0.

The simulator matches clubs by name across sessions. For example, if
the file contains **Harbour Owls** and you have **HARBOUR OWLS**, the
preview shows which saved club you can link or replace. Replacing it
keeps your local spelling. The cup keeps the name from the file.

Search for a team to narrow the list. **Select shown** and **Clear shown**
affect only the visible teams. Clear the search to review all selections
or use **Select all** to choose every available team.

| What the preview shows | What happens if you check the box |
| --- | --- |
| **Save to My Teams** | Add the file's lineup and badge to My Teams. |
| **Replace saved lineup** | Overwrite the saved team with the file's copy after confirmation. |
| **Link matching saved lineup** or **Use matching saved lineup** | Reuse the identical saved players and badge. |
| **In play · Locked** | The box is disabled. The cup uses its own copy. |

An unfinished cup locks checked teams until it ends, is abandoned or
is replaced. A completed cup adds no locks. Its recordings keep the
original lineups even if you later edit a saved team. The preview asks
for confirmation if a change will update Exhibition and clear its report,
or if a shared lineup in another cup's draft will change or become locked.

Import the same file again to restart from that point. A file saved after
three games resumes at match four. Past games replay exactly, and future
games use fresh randomness. Tournament files are limited to 64 MB.

## Accessibility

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
- In the World Cup draw, focus **⇄** or **Choose team** and press **Enter**
  to open the picker. With [prompts](#confirmation-prompts) on, choosing
  a team already in the draw opens a dialog with **Go back** in focus.
  Press **Tab** then **Enter** to confirm the move or swap, or **Escape**
  to keep the draw. Focus returns
  to the position you were editing.
- In a World Cup import, **Down Arrow** from the search box focuses the
  first available team in the filtered list. To bypass the checkboxes,
  **Tab** to **Skip team list** and press **Enter**. This keeps your
  selections and moves to the confirmation or import button.
- When browsing groups, reaching the first or last group with an arrow
  button moves focus to the group menu. At the ends of a knockout round,
  focus moves to the available paging button. Leaving a replay returns
  you to its fixture.
- Press **Escape** to close the current dialog. Closing the badge chooser
  keeps the lineup draft open. Closing the lineup editor discards unsaved
  changes.

### Confirmation prompts

Open **Preferences** with the sliders icon beside **Match rules**.
Under **Tournaments**, uncheck **Show confirmation prompts** to make
these actions immediate. Check it again at any time to restore the prompts.

- In either cup, select **Change setup** before kickoff. You lose cup-only
  edits and keep changes saved to My Teams.
- In a World Cup draw, move or swap teams, replace a cup lineup, clear
  or randomise groups and redraw the field. Replacing a team can erase
  its cup-only edits.
- Finish a World Cup group, the group stage or a knockout round.
- Finish either cup and reveal the champion.

Prompts start on. Even with them off, you still confirm before abandoning
a cup, clearing results, replacing a cup on import or removing or
overwriting saved teams.

The browser remembers both preferences in local storage for this site.
Clearing site data resets them. If storage is blocked, changes last until
you reload. Export teams and cups to keep them across sessions.

### Motion preferences

Open **Preferences** using the sliders icon beside **Match rules**.
**Follow device** is the default and responds to changes in your device's
reduced motion setting. **Always reduce motion** keeps the loading indicator
still and makes control changes instant. Both options leave match timing,
playback speed and highlights unchanged.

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

## Command line

For offline play, install Python 3 and run the following command from
the repository root. Use `python3` or `py` if needed.

```bash
python main.py
```

Follow the menu prompts to create teams, save or load them, simulate matches,
or start tournaments. The CLI works offline.

To simulate a House Cup, follow these steps.

1. Choose **Play a tournament** from the menu.
2. Enter `4` when asked for the number of teams.
3. Watch the simulated matches and view the standings.

For a World Cup, enter `16`, `32` or `64` teams, then type `standard` or
`canon` to choose the group stage rules. Older versions call Standard
rules `fifa`. The current CLI still accepts that input.

### Save and load teams

1. Choose **Save teams to file** and enter a filename such as `teams.json`.
2. Choose **Load teams from file** and enter the same filename to restore them.

Loading a team list replaces your current teams, even when the list is
empty (`[]`). Save any changes you want to keep first. If you leave the
filename blank or the CLI cannot read the team list, your current teams
stay in place.

You can also load [DenSKo.json](../DenSKo.json) to play Denmark against
South Korea. Choose **Simulate a match** and enter the team names.

## Startup help

- **Page could not load** means a script or stylesheet may be missing.
  Check your connection and select **Reload page**.
- If **Background worker** fails, check that your browser allows workers.
  For a local copy, follow the [local server instructions](development.md#run-locally).
  Opening `index.html` directly from disk won't start the simulator.
- If **Python runtime** fails, check that your network allows downloads
  from `cdn.jsdelivr.net`, then select **Try again**.
- If **Match engine** fails, select **Try again**. If you're hosting the
  simulator, check that you served the entire project or extracted ZIP,
  including the Python files and team data outside `web/`.

If a running session is interrupted, **Start new session** clears the
current teams and tournaments. You can import previously exported files.
Export your progress between matches to keep it across restarts.
