# Quidditch Cup Simulation

**[Play in your browser](https://vladyslavsynytskyi.github.io/Quidditch_cup_simulation/)** · [Player manual](docs/manual.md) · [Download the browser ZIP](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/releases/latest/download/quidditch-cup.zip)

Watch a match, build a team or run a tournament. The online simulator
needs a modern browser and an internet connection. No installation required.

## Play your first match

1. Open **Exhibition**. Keep the two random teams or select **Change team** under either crest.
2. Select **Simulate match**. Adjust the speed, or pause and use **Next highlight** to step through the action.
3. At full time, choose **Replay** to watch the same game or **Rematch** for a fresh simulation.

<details>
<summary>Preview the scoreboard and highlights</summary>

![Denmark leads South Korea 20–10 in the 16th minute, with match statistics and six highlights.](docs/screenshots/exhibition.png)

</details>

## Teams and tournaments

- **[Teams](docs/manual.md#create-and-edit-teams)** — Name your players, adjust their skills and choose a badge. Try **Import** with [Denmark and South Korea](DenSKo.json) or [16 European clubs](European-Clubs-16.json).
- **[House Cup](docs/manual.md#play-a-house-cup)** — Pick your lineups and play all six fixtures between the four houses.
- **[World Cup](docs/manual.md#draw-a-world-cup)** — Draw 16, 32 or 64 teams or [build your own groups](docs/manual.md#customise-the-draw) with countries, houses and saved clubs. Compare lineups through the final.

For a ready-made draw, download the [European Clubs Cup](European-Clubs-Cup.json)
and choose **Cups → World Cup → Import tournament → Continue cup**.

**Export before reloading or closing the tab.** Use **Teams → Export** for rosters
or **Export tournament** between games to [resume a cup](docs/manual.md#save-or-resume-a-tournament) later.

## Run locally

With Python 3 installed, run `python main.py` from the repository root to
[play offline in the terminal](docs/manual.md#command-line).
For the browser version, follow the [local server instructions](docs/development.md#run-locally).

[Development guide](docs/development.md) · [Engine reference](docs/engine.md) · [Release notes](https://github.com/VladyslavSynytskyi/Quidditch_cup_simulation/releases/latest) · [Roadmap](docs/roadmap.md)

---

This non-commercial fan project is unaffiliated with the Harry Potter franchise.
[Credits and legal notices](docs/legal.md).
