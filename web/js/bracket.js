"use strict";

// Keep the worker's draw, scores and winners intact. Later rounds are scheduled
// only after the previous round closes, with adjacent winners paired in order.
function knockoutRounds(cup) {
  const rounds = cup.rounds.filter(round => !round.standings);
  if (!rounds.length) return rounds;
  let previous = rounds.at(-1).fixtures;
  const titles = { 8: "Round of 16", 4: "Quarterfinals", 2: "Semifinals", 1: "Finals" };
  while (previous.length > 1) {
    const fixtures = [];
    for (let i = 0; i < previous.length; i += 2) {
      const first = previous[i], second = previous[i + 1];
      fixtures.push({
        fixtureNumber: previous.at(-1).fixtureNumber + fixtures.length + 1,
        team1: first.winner, team2: second.winner,
        sources: [first.fixtureNumber, second.fixtureNumber],
      });
    }
    rounds.push({ title: titles[fixtures.length], fixtures });
    previous = fixtures;
  }
  return rounds;
}

// A winner occupies its next bracket position immediately, even while the
// neighbouring fixture is undecided. Keep that position in the comparison.
function survivingTeams(rounds, index) {
  const following = rounds[index + 1];
  return rounds[index].fixtures.flatMap((game, i) => {
    if (!game.winner) {
      return [game.team1, game.team2].map(name => ({ name, match: game.fixtureNumber }));
    }
    if (!following) return [{ name: game.winner }];
    const next = following.fixtures[Math.floor(i / 2)];
    const waitingFor = next.team1 && next.team2 ? null : next.sources[1 - i % 2];
    return [{ name: game.winner, match: next.fixtureNumber, waitingFor }];
  });
}

function createWorldBracket(participant, onReplay) {
  const get = id => document.getElementById(id);
  const tree = get("bracket-tree");
  const controls = get("bracket-rounds");
  const pages = get("bracket-pages");
  const previous = get("bracket-prev");
  const next = get("bracket-next");
  const view = get("world-bracket");
  const tables = get("world-tables");
  const nav = get("world-stage-nav");
  const bracketButton = get("world-show-bracket");
  const groupsButton = get("world-show-groups");
  let rounds = [];
  let selected, offset, nextNumber;

  function showBracket(show) {
    view.hidden = !show;
    tables.hidden = show;
    get("world-skills").hidden = get("world-skills-title").hidden = show;
    get("knockout-skills").hidden = get("knockout-skills-title").hidden = !show;
    get("knockout-sort-label").hidden = !show || !nextNumber;
    bracketButton.setAttribute("aria-pressed", String(show));
    groupsButton.setAttribute("aria-pressed", String(!show));
  }
  bracketButton.onclick = () => showBracket(true);
  groupsButton.onclick = () => showBracket(false);

  function advanceLink(name, index, label) {
    const round = rounds[index];
    const game = round?.fixtures.find(g => g.team1 === name || g.team2 === name);
    if (!game) return null;
    const number = game.fixtureNumber;
    const button = element("button", "advance-link", label ? label + " →" : "→ Match " + number);
    button.title = "Follow " + name + " to match " + number;
    button.setAttribute("aria-label", button.textContent + " · " + button.title);
    button.onclick = () => {
      showBracket(true);
      selectRound(index, number);
      const card = tree.querySelector('[data-fixture="' + number + '"]');
      const team = card.querySelectorAll(".bracket-team")[game.team1 === name ? 0 : 1];
      team.tabIndex = -1;
      team.focus({ preventScroll: true });
      card.scrollIntoView({ block: "nearest" });
    };
    return button;
  }

  function matchCard(game, index, final) {
    const card = element("article", "card bracket-game");
    card.dataset.fixture = game.fixtureNumber;
    const current = nextNumber === game.fixtureNumber;
    if (current) card.setAttribute("aria-current", "step");
    const header = element("div", "bracket-label");
    header.append("Match " + game.fixtureNumber);
    if (current) header.append(element("strong", "", "Next"));
    if (game.score) {
      const tied = game.score[0] === game.score[1];
      const link = !final && advanceLink(game.winner, index + 1);
      if (tied || !link) header.append(element("span", "", tied ? "Decided by Snitch" : "Full time"));
      if (link) header.append(link);
      header.append(cupReplayButton(game, onReplay));
    }
    card.append(header);
    [game.team1, game.team2].forEach((name, side) => {
      const row = element("div", "bracket-team");
      if (name) {
        row.append(participant(name));
        if (game.winner === name) {
          row.classList.add("winner");
          const mark = element("span", "winner-mark", "✓");
          mark.setAttribute("role", "img");
          mark.setAttribute("aria-label", final ? "Champion" : "Winner");
          row.append(mark);
        }
      } else {
        row.append(element("span", "bracket-placeholder", "Winner of match " + game.sources[side]));
      }
      if (game.score) row.append(element("strong", "bracket-score", game.score[side]));
      card.append(row);
    });
    return card;
  }

  function render() {
    // Limit a section to four matches feeding two matches and then one.
    // The final three rounds stay together. Phones show the selected column.
    const start = Math.min(selected, Math.max(0, rounds.length - 3));
    const total = rounds[start].fixtures.length;
    pages.hidden = total <= 4;
    previous.disabled = !offset;
    next.disabled = offset + 4 >= total;
    get("bracket-range").textContent = "Page " + (offset / 4 + 1) + " of " + Math.ceil(total / 4);
    Array.from(controls.children).forEach((button, i) => button.setAttribute("aria-pressed", String(i === selected)));
    const columns = rounds.slice(start, start + 3).map((round, depth) => {
      const from = offset / 2 ** depth;
      const games = round.fixtures.slice(from, from + 4 / 2 ** depth);
      const column = element("section", "bracket-column");
      if (start + depth === selected) column.classList.add("selected");
      const final = round.fixtures.length === 1;
      if (final) column.classList.add("bracket-final");
      const heading = element("h3", "", final ? "Final" : round.title);
      const list = element("ol");
      for (const game of games) {
        const slot = element("li");
        slot.append(matchCard(game, start + depth, final));
        list.append(slot);
      }
      column.append(heading, list);
      return column;
    });
    tree.replaceChildren(...columns);
  }

  function selectRound(index, fixtureNumber = nextNumber) {
    selected = index;
    const position = rounds[index].fixtures.findIndex(game => game.fixtureNumber === fixtureNumber);
    offset = Math.max(0, Math.floor(position / 4)) * 4;
    render();
  }

  function focusReplay(button, fixtureNumber) {
    // A wide screen can show a neighbouring round that a phone hides.
    if (tree.contains(button) && !button.getClientRects().length) {
      selectRound(rounds.findIndex(r => r.fixtures.some(game => game.fixtureNumber === fixtureNumber)), fixtureNumber);
      button = tree.querySelector('[data-fixture="' + fixtureNumber + '"] .cup-replay');
    }
    button.focus();
  }

  function page(button, step) {
    const focused = document.activeElement === button;
    offset += step;
    render();
    if (focused && button.disabled) (button === next ? previous : next).focus();
  }
  previous.onclick = () => page(previous, -4);
  next.onclick = () => page(next, 4);

  function reset() {
    rounds = [];
    controls.replaceChildren();
    tree.replaceChildren();
    nav.hidden = true;
    get("world-group-nav").append(get("world-count"));
    showBracket(false);
  }

  function update(cup) {
    if (cup.stage === "groups") return [];
    rounds = knockoutRounds(cup);
    nextNumber = cup.nextFixture?.fixtureNumber;
    nav.hidden = false;
    nav.append(get("world-count"));
    showBracket(true);
    controls.replaceChildren(...rounds.map((round, i) => {
      const button = element("button", "", round.fixtures.length === 1 ? "Final" : round.title);
      button.onclick = () => selectRound(i);
      return button;
    }));
    const current = cup.champion ? rounds.length - 1 : rounds.findIndex(r => r.roundNumber === cup.currentRound);
    selectRound(current);
    return survivingTeams(rounds, current);
  }

  return { update, reset, focusReplay, advanceLink };
}
