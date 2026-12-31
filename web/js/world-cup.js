"use strict";

function createWorldCupView(send, edit, files, showPicker) {
  const get = id => document.getElementById(id);
  const setup = get("world-setup");
  const review = get("world-review");
  const progress = get("world-progress");
  const groups = get("world-groups");
  const filter = get("world-filter");
  const groupSelect = get("world-group");
  const knockoutSort = get("knockout-sort");
  const ties = get("world-ties");
  const confirmation = get("world-confirm");
  const bracket = createWorldBracket(participant, replay);
  const watch = get("world-watch");
  const viewer = get("world-viewer");
  const player = createCupPlayer(finishWatched, {
    viewer, prefix: "world-game-", titleId: "world-watch-title", backId: "world-back",
  });
  const back = get("world-back");
  const exitReplay = get("world-exit-replay");
  let replayOrigin;
  let draft, cup, pending, focusId;
  let rounds = [];
  let survivors = [];
  let entrants = new Map();
  const edited = new Set();
  let frozen = new Map();
  const updateTools = files.connect("world", request, () => cup, () => !!draft || !viewer.hidden);

  function request(action, fields = {}) {
    if (get("cups-view").inert) return;
    if (!viewer.hidden && action !== "finish-watched" && action !== "end-replay") return;
    get("world-error").hidden = true;
    send({ type: "world-cup", action, cupId: draft?.cupId ?? cup?.cupId, ...fields });
  }

  function confirmAction(title, note, label, action, fields) {
    // Protect the cup from kickoff onwards, even before its first result.
    if (!cupPrompts.checked && (draft || action !== "discard")) {
      return request(action, { ...fields, confirmed: true });
    }
    get("world-confirm-title").textContent = title;
    get("world-confirm-note").textContent = note;
    get("world-confirm-action").textContent = label;
    pending = { action, fields };
    confirmation.showModal();
  }

  confirmation.onsubmit = event => {
    if (event.submitter.value === "confirm") request(pending.action, { ...pending.fields, confirmed: true });
  };

  function updateFormat() {
    const size = Number(setup.elements.size.value);
    const fifa = setup.elements.rules.value === "fifa";
    const groups = size / 4;
    const matches = groups * (fifa ? 8 : 7) - 1;
    get("world-format").textContent = size + (draft ? " teams · " : " countries · ") + matches + " matches";
    get("world-title").textContent = draft || cup ? "World Cup · " + (fifa ? "Standard" : "Canon") : "World Cup";
  }

  setup.onchange = updateFormat;
  setup.onsubmit = event => {
    event.preventDefault();
    request("setup", { size: Number(setup.elements.size.value), rules: setup.elements.rules.value,
      mode: setup.elements.mode.value });
  };

  function chooseButton(slot, source) {
    const useSaved = source === "linked";
    const text = useSaved ? "Use saved lineup" : "Generate lineup";
    const button = element("button", "world-choose", text);
    if (slot.players) updateCupPromptButton(button);
    button.setAttribute("aria-label", text + " for " + slot.name);
    button.onclick = () => {
      focusId = slot.id;
      const fields = { id: slot.id, source };
      if (!slot.players) return request("choose", fields);
      const note = useSaved
        ? "This replaces the cup-only players and badge with the saved team. Future edits will update My Teams."
        : "This creates a fresh lineup for the cup. The saved team stays in My Teams.";
      confirmAction("Change " + slot.name + "?", note, text, "choose", fields);
    };
    return button;
  }

  function changeTeam(slot, group, position) {
    const temporary = draft.mode === "temporary";
    const locations = new Map();
    draft.groups.forEach((ids, index) => ids.forEach(id => {
      if (id) locations.set(id, index + 1);
    }));
    const slots = new Map(draft.lineups.map(team => [team.id, team]));
    const entries = Array.from(entrants.values(), entry => {
      const { id, name, kind, continent } = entry;
      const saved = !temporary && entry.players;
      const team = saved ? { ...entry } : { id, name, kind, continent };
      // A swap moves the cup's current badge, even if a different one is saved.
      if (slots.has(id)) team.badge = slots.get(id).badge;
      return team;
    });
    showPicker(entries, {
      title: (slot ? "Change team" : "Choose team") + " · Group " + (group + 1),
      note: !slot ? "Choosing a team in the draw moves it here."
        : temporary ? "Choose a team in the draw to swap."
        : "Saved teams link to My Teams. Drawn teams swap places.",
      current: slot?.id, groups: locations, temporary,
      select(id) {
        const next = draft.groups.map(ids => [...ids]);
        const other = locations.get(id);
        const name = entrants.get(id).name;
        const fields = { groups: next };
        focusId = id;
        next[group][position] = id;
        if (other) {
          const target = next[other - 1];
          target[draft.groups[other - 1].indexOf(id)] = slot?.id ?? null;
          if (!slot) {
            const from = other === group + 1 ? "" : " from Group " + other;
            confirmAction("Move " + name + "?", "Move" + from + " to position " + (position + 1) + " in Group " +
              (group + 1) + "? The previous slot will be empty. The lineup and badge stay with the team.",
              "Move team", "update-draw", fields);
            return;
          }
          const where = other === group + 1 ? "in Group " + other
            : "between Group " + (group + 1) + " and Group " + other;
          confirmAction("Swap teams?", "Swap " + slot.name + " and " + name + " " + where +
            "? Both teams keep their lineups and badges.", "Swap teams", "update-draw", fields);
          return;
        }
        if (!temporary && entrants.get(id).players) fields.linkedIds = [id];
        if (slot && edited.has(slot.id)) {
          confirmAction("Replace " + slot.name + "?", "Choosing " + name + " will discard your cup-only edits to " +
            slot.name + ".", "Replace team", "update-draw", fields);
        } else {
          request("update-draw", fields);
        }
      },
    });
  }

  function emptyRow(group, position) {
    const wrapper = element("div", "world-slot");
    const add = element("button", "world-empty", "Choose team");
    add.setAttribute("aria-label", "Choose team, Group " + (group + 1) + ", position " + (position + 1));
    add.setAttribute("aria-haspopup", "dialog");
    add.onclick = () => changeTeam(null, group, position);
    wrapper.append(add);
    return wrapper;
  }

  function groupActions(index, empty) {
    const number = index + 1;
    const actions = element("div", "world-group-actions");
    const clear = element("button", "world-clear-group", "Clear group");
    clear.disabled = empty;
    clear.setAttribute("aria-label", "Clear Group " + number);
    updateCupPromptButton(clear);
    clear.onclick = () => {
      const next = draft.groups.slice();
      next[index] = [null, null, null, null];
      confirmAction("Clear Group " + number + "?", "Remove the teams from this group only. " + discardNote,
        "Clear group", "update-draw", { groups: next });
    };
    const randomise = element("button", "world-randomise-group", "Randomise");
    randomise.setAttribute("aria-label", "Randomise Group " + number);
    if (!empty) updateCupPromptButton(randomise);
    randomise.onclick = () => {
      if (empty) return request("randomise-group", { group: number });
      confirmAction("Randomise Group " + number + "?", "Replace this group with four new countries. " +
        discardNote, "Randomise", "randomise-group", { group: number });
    };
    actions.append(clear, randomise);
    return actions;
  }

  function teamRow(slot, open, group, position) {
    const entry = entrants.get(slot.id);
    const linked = slot.source === "linked";
    const missing = slot.source === "missing";
    const saved = draft.mode === "mine" && entry.players;
    const row = element("details", "world-country");
    row.dataset.id = slot.id;
    row.dataset.source = slot.source;
    const summary = element("summary");
    const label = element("strong", "", slot.name);
    const source = missing ? "Choose a lineup" : linked && entry.cupLocked ? "House Cup · Locked"
      : linked ? (entry.locked ? "In match · Locked" : "My Teams")
      : saved ? (entry.locked ? "Saved team in play" : "Saved lineup available") : "Cup only";
    label.append(element("small", "", source));
    summary.append(cupCrest(slot), label);
    if (!missing) {
      const rating = element("span", "world-rating", teamRating(slot.players));
      rating.title = teamRatingHint;
      summary.append(rating);
    }
    row.append(summary);
    const actions = element("div", "world-actions");
    if (missing) {
      row.append(element("p", "", "The saved team was removed or renamed. Choose a replacement."));
    } else {
      row.append(playerList(slot));
      const button = element("button", "world-edit", "Edit lineup");
      button.setAttribute("aria-label", "Edit World Cup lineup for " + slot.name);
      button.setAttribute("aria-haspopup", "dialog");
      button.disabled = linked && !!entry.locked;
      button.onclick = () => {
        focusId = slot.id;
        edit(slot, draft.mode, fields => request("edit", fields));
      };
      actions.append(button);
    }
    if ((linked || missing) && entry.kind !== "custom") actions.append(chooseButton(slot, "private"));
    if (!linked && saved && !entry.exhibitionLocked) actions.append(chooseButton(slot, "linked"));
    row.append(actions);
    row.open = open || missing;
    const change = element("button", "world-change", "⇄");
    change.title = "Change team";
    change.setAttribute("aria-label", "Change team, " + slot.name + ", Group " + (group + 1));
    change.setAttribute("aria-haspopup", "dialog");
    change.onclick = () => changeTeam(slot, group, position);
    const wrapper = element("div", "world-slot");
    wrapper.append(row, change);
    return wrapper;
  }

  function showGroups() {
    for (const card of groups.children) card.hidden = !!filter.value && card.dataset.group !== filter.value;
  }
  filter.onchange = showGroups;

  function setTeams(catalogue, releasedId) {
    for (const entry of catalogue) entry.worldLinked = false;
    if (!draft) return;
    entrants = new Map(catalogue.filter(e => draft.mode === "mine" || e.kind !== "custom").map(e => [e.id, e]));
    // Removing a custom club also removes its identity. Built-ins can still generate a new lineup.
    if (releasedId && !entrants.has(releasedId)) {
      draft.lineups = draft.lineups.filter(slot => slot.id !== releasedId);
      draft.groups = draft.groups.map(ids => ids.map(id => id === releasedId ? null : id));
    }
    const slots = new Map(draft.lineups.map(slot => [slot.id, slot]));
    const open = new Set([...groups.querySelectorAll("details[open]")].map(row => row.dataset.id));
    let linked = 0, available = 0, locked = false;
    for (const slot of draft.lineups) {
      const entry = entrants.get(slot.id);
      if (slot.source === "linked") {
        if (releasedId === slot.id || !entry.players) {
          Object.assign(slot, { source: "missing", players: null, badge: null });
        } else {
          entry.worldLinked = true;
          linked++;
          if (entry.exhibitionLocked) locked = true;
          Object.assign(slot, { name: entry.name, players: entry.players, badge: entry.badge });
        }
      } else if (entry.players && !entry.exhibitionLocked) available++;
    }
    const vacancies = draft.size - draft.lineups.length;
    const missing = draft.groups.findIndex(ids => ids.some(id => slots.get(id)?.source === "missing"));
    if (missing >= 0 && filter.value) filter.value = String(missing + 1);
    const cards = draft.groups.map((ids, i) => {
      const card = element("section", "card world-group");
      card.dataset.group = i + 1;
      const heading = element("div", "card-heading");
      heading.append(element("h3", "", "Group " + (i + 1)), element("span", "", "Rating"));
      card.append(heading, ...ids.map((id, position) => id
        ? teamRow(slots.get(id), open.has(id), i, position) : emptyRow(i, position)),
        groupActions(i, ids.every(id => id === null)));
      return card;
    });
    groups.replaceChildren(...cards);
    showGroups();
    const mode = draft.mode === "temporary" ? "Temporary teams" : linked + " linked · " + available + " saved lineups available";
    get("clear-world").disabled = !draft.lineups.length;
    get("fill-world").disabled = !vacancies;
    const count = vacancies + (vacancies === 1 ? " empty slot" : " empty slots");
    get("world-summary").textContent = mode + ". " + (vacancies
      ? count + " across all groups." : "Select a team to review its players. Use ⇄ to change teams.");
    get("start-world").disabled = !!vacancies || missing >= 0 || locked;
    get("world-note").textContent = missing >= 0 ? "Choose a replacement in Group " + (missing + 1) + " before kickoff."
      : vacancies ? "Choose teams or use Fill empty slots before kickoff. " + count + " remaining."
      : locked ? "Finish the exhibition or unlink the team in play before starting."
      : linked ? "Starting fixes all lineups and locks linked teams in My Teams and Exhibition until the cup ends."
      : "All lineups will be fixed for the duration of this cup.";
  }

  function participant(name) {
    const label = element("span", "cup-house");
    label.append(cupCrest(frozen.get(name)), name);
    return label;
  }

  function renderTable(group) {
    const canon = cup.rules === "canon";
    const showTies = ties.getAttribute("aria-pressed") === "true";
    const columns = [["#", "Rank and change since the last match"], ["Team", "Team"]];
    if (showTies) {
      if (canon) columns.push(["SC", "Snitches caught"], ["Min", "Total catching time in minutes"]);
      columns.push(["+/-", "Score difference"], ["For", "Points scored"], ["Ag", "Points conceded"]);
    } else {
      columns.push(["P", "Played"], ["W", "Won"], ["D", "Drawn"], ["L", "Lost"], ["+/-", "Score difference"]);
    }
    columns.push(["Pts", "Group points"]);
    get("world-head").replaceChildren(...columns.map(([label, title]) => {
      const th = element("th", "", label);
      th.scope = "col";
      th.title = title;
      th.setAttribute("aria-label", title);
      return th;
    }));

    const played = group.fixtures.filter(game => game.score);
    const rows = group.standings.map((stats, index) => {
      const tr = document.createElement("tr");
      const name = element("th");
      name.scope = "row";
      name.append(participant(stats.name));
      if (group.qualifiers.includes(stats.name)) {
        tr.className = "qualified";
        const status = element("small");
        status.append(bracket.advanceLink(stats.name, 0, "Qualified") || "Qualified");
        name.append(status);
      } else if (played.length && !group.qualifiers.length && index < cup.qualifiersPerGroup) {
        tr.className = "provisional";
        name.append(element("small", "", "Provisional"));
      }
      if (played.length && index + 1 === cup.qualifiersPerGroup) tr.classList.add("qualification-line");
      tr.append(rankCell(index + 1, cup.previousRanks[stats.name]), name);
      const diff = stats.diff > 0 ? "+" + stats.diff : stats.diff;
      const cells = [];
      if (showTies) {
        if (canon) cells.push(stats["snitches caught"], stats["total snitch catching time"]);
        cells.push(diff, stats.scored, stats.conceded);
      } else {
        const games = played.filter(game => game.team1 === stats.name || game.team2 === stats.name);
        const draws = games.filter(game => game.score[0] === game.score[1]).length;
        const wins = games.filter(game => {
          const side = game.team1 === stats.name ? 0 : 1;
          return game.score[side] > game.score[1 - side];
        }).length;
        cells.push(games.length, wins, draws, games.length - wins - draws, diff);
      }
      for (const value of [...cells, stats.points]) tr.append(element("td", "", value));
      return tr;
    });
    get("world-standings").replaceChildren(...rows);
    const places = canon ? "The group winner advances." : "The top two advance.";
    const scoring = canon ? "Win 2 + margin bonus · Draw 1" : "Win 1 · Draw ½";
    const ranking = canon ? "most Snitches caught (SC), fewest total catching minutes (Min), " : "";
    get("world-ranking").textContent = showTies
      ? "Ties on points use " + ranking + "score difference, points scored (For), then draw order. Ag means points conceded."
      : scoring + " · Loss 0. " + places;
  }

  function skillRow(name) {
    const { players } = frozen.get(name);
    const row = element("tr");
    const team = element("th");
    team.scope = "row";
    team.append(participant(name));
    row.append(team);
    // Imported rosters can list the seven positions in any order.
    for (const role of ["Chaser", "Beater", "Keeper", "Seeker"]) {
      const cell = element("td");
      const lineup = players.filter(player => player.role === role);
      const label = element("span", "skill-label", lineup.length > 1 ? role + "s" : role);
      label.setAttribute("aria-hidden", "true");
      const skills = element("div", "skill-values");
      for (const player of lineup) {
        const value = element("span");
        value.title = player.name;
        const meter = element("span", "meter");
        meter.style.setProperty("--skill", player.skill * 10 + "%");
        value.append(element("span", "sr-only", player.name + ", skill "), element("b", "", player.skill), meter);
        skills.append(value);
      }
      cell.append(label, skills);
      row.append(cell);
    }
    const rating = element("td", "skill-rating", teamRating(players));
    rating.title = teamRatingHint;
    row.append(rating);
    return row;
  }

  function renderKnockoutSkills() {
    const teams = survivors.slice();
    const rating = team => teamRating(frozen.get(team.name).players);
    if (knockoutSort.value === "rating") teams.sort((a, b) => rating(b) - rating(a));
    if (knockoutSort.value === "name") teams.sort((a, b) => a.name.localeCompare(b.name, "en"));
    get("knockout-skills-title").textContent = cup.champion ? "Champion" : teams.length + " teams remaining";
    get("knockout-skills").replaceChildren(...teams.map(({ name, match, waitingFor }, i) => {
      const row = skillRow(name);
      if (!match) return row;
      const next = match === cup.nextFixture.fixtureNumber;
      if (next) row.classList.add("skill-next");
      if (knockoutSort.value === "bracket" && i && match !== teams[i - 1].match) row.classList.add("skill-pair");
      const label = waitingFor ? "Awaits winner of match " + waitingFor
        : (next ? "Next · " : "") + "Match " + match;
      row.cells[0].append(element("small", "", label));
      return row;
    }));
  }
  knockoutSort.onchange = renderKnockoutSkills;

  function renderGroup() {
    const group = rounds[groupSelect.selectedIndex];
    get("world-prev-group").disabled = groupSelect.selectedIndex === 0;
    get("world-next-group").disabled = groupSelect.selectedIndex === rounds.length - 1;
    get("world-current").hidden = cup.stage !== "groups" || cup.currentRound === group.roundNumber;
    get("world-current").textContent = "Go to Group " + cup.currentRound;
    get("world-group-count").textContent = group.fixtures.filter(game => game.score).length +
      " of " + group.fixtures.length + " played";
    renderTable(group);
    const fixtures = group.fixtures.map(game => {
      const row = element("li");
      const next = game.fixtureNumber === cup.nextFixture?.fixtureNumber;
      if (next) row.setAttribute("aria-current", "step");
      const score = game.score ? game.score.join(" – ") : next ? "Next" : "vs";
      row.append(participant(game.team1), element("strong", "", score), participant(game.team2));
      if (game.score) row.append(cupReplayButton(game, replay));
      if (game.score && !game.catcher) row.append(element("small", "", "Time limit · " + game.duration + " min"));
      return row;
    });
    get("world-schedule").replaceChildren(...fixtures);
    get("world-skills-title").textContent = group.title + " · Team comparison";
    get("world-skills").replaceChildren(...group.standings.map(team => skillRow(team.name)));
  }

  function viewGroup(index) {
    groupSelect.selectedIndex = index;
    renderGroup();
  }
  groupSelect.onchange = renderGroup;
  for (const [button, step] of [[get("world-prev-group"), -1], [get("world-next-group"), 1]]) {
    button.onclick = () => {
      const focused = document.activeElement === button;
      viewGroup(groupSelect.selectedIndex + step);
      if (focused && button.disabled) groupSelect.focus();
    };
  }
  get("world-current").onclick = () => {
    viewGroup(cup.currentRound - 1);
    groupSelect.focus();
  };
  for (const button of [ties, get("world-record")]) {
    button.onclick = () => {
      ties.setAttribute("aria-pressed", String(button === ties));
      get("world-record").setAttribute("aria-pressed", String(button !== ties));
      renderTable(rounds[groupSelect.selectedIndex]);
    };
  }

  function renderProgress(viewed) {
    const next = cup.nextFixture;
    const fixtures = cup.rounds.flatMap(r => r.fixtures);
    const round = cup.rounds[cup.currentRound - 1];
    const inGroups = cup.stage === "groups";
    rounds = cup.rounds.filter(r => r.standings);
    groupSelect.replaceChildren(...rounds.map(r => {
      const status = r.qualifiers.length ? "Complete" : r === round ? "Current" : "Upcoming";
      return new Option(r.title + " · " + status, r.roundNumber);
    }));
    survivors = bracket.update(cup);
    if (survivors.length) renderKnockoutSkills();
    viewGroup(viewed);
    get("world-stage").textContent = inGroups
      ? round.title + " · Match " + (round.fixtures.findIndex(g => !g.score) + 1) + " of " + round.fixtures.length
      : next ? (round.fixtures.length === 1 ? "Final" : round.title) : "World Cup champion";
    if (next) get("world-stage").removeAttribute("aria-describedby");
    else get("world-stage").setAttribute("aria-describedby", "world-matchup world-record-summary world-last");
    get("world-count").textContent = cup.played + " of " + cup.totalFixtures + " played";
    const matchup = get("world-matchup");
    if (next) matchup.replaceChildren(participant(next.team1), element("span", "cup-vs", "vs"), participant(next.team2));
    else matchup.replaceChildren(participant(cup.champion));
    get("world-live").classList.toggle("champion", !next);
    get("world-record-summary").hidden = !!next;
    get("world-record-summary").textContent = next ? "" : championRecord(cup.champion, fixtures);
    get("world-new").hidden = get("world-champion-actions").hidden = !!next;
    watch.hidden = get("world-next").hidden = !next;
    watch.querySelector("b").textContent = next && round.fixtures.length === 1 ? "Watch final" : "Watch next";
    get("world-next").textContent = next && round.fixtures.length === 1 ? "Simulate final" : "Simulate next";
    get("world-round").hidden = !next || (!inGroups && round.fixtures.length === 1);
    get("world-round").textContent = inGroups ? "Finish group " + cup.currentRound : "Finish round";
    get("world-groups-finish").hidden = !inGroups || cup.currentRound === rounds.length;
    get("world-finish").hidden = cup.totalFixtures - cup.played <= 1;
    get("close-world").hidden = !next;
    get("world-lock-note").textContent = cup.lockedIds.length ? "Linked teams are locked until the cup ends."
      : next ? "Lineups are fixed for this cup." : "All matches are complete.";
    const last = fixtures.filter(game => game.score).at(-1);
    get("world-last").hidden = !last;
    let result = "";
    if (last) {
      const label = next ? "Full time" : cup.rules === "canon" ? "Canon final" : "Standard final";
      result = label + " · " + last.team1 + " " + last.score.join(" – ") + " " + last.team2;
      if (last.winner && last.score[0] === last.score[1]) {
        result += " · " + last.winner + (next ? " advances" : " wins") + " with the Snitch";
      }
    }
    get("world-last").textContent = result;
  }

  function replay(fixtureNumber, button) {
    if (!viewer.hidden || get("cups-view").inert) return;
    // Keep the actual row or card, including the visitor's group, tab and bracket page.
    replayOrigin = { fixtureNumber, button };
    request("replay", { fixtureNumber });
  }

  function showMatch({ action, recording, fixtureNumber }, visible) {
    const replaying = action === "replay";
    stopCupMotion(get("world-view"));
    const round = cup.rounds.find(r => r.fixtures.some(game => game.fixtureNumber === fixtureNumber));
    const final = round.fixtures.length === 1;
    const stage = final ? "Final" : round.title;
    const title = get("world-watch-title");
    title.textContent = (replaying ? "Replay" : "World Cup") + " · " + stage + " · Match " + fixtureNumber;
    get("world-banner").hidden = progress.hidden = true;
    viewer.hidden = false;
    updateTools();
    exitReplay.hidden = !replaying;
    back.disabled = true;
    back.textContent = "Back to cup";
    if (!get("world-view").hidden) get("cups-view").setAttribute("aria-labelledby", title.id);
    const teams = [frozen.get(recording.team1), frozen.get(recording.team2)];
    player.prepare(teams, teams);
    if (visible) window.scrollTo(0, 0);
    player.play(recording, replaying, round.standings ? null : final ? "final" : "knockout");
    if (!visible) player.pause();
  }

  function allowReturn() {
    back.disabled = false;
    exitReplay.hidden = true;
    if (!get("cups-view").hidden && !get("world-view").hidden) back.focus();
  }

  function finishWatched() {
    if (replayOrigin) return allowReturn();
    back.disabled = true;
    request("finish-watched", { fixtureNumber: cup.nextFixture.fixtureNumber });
  }

  function hideMatch() {
    player.stop();
    viewer.hidden = exitReplay.hidden = true;
    updateTools();
    get("world-banner").hidden = progress.hidden = false;
    get("world-watch-title").textContent = "";
    if (!get("world-view").hidden) get("cups-view").setAttribute("aria-labelledby", "world-title");
    replayOrigin = null;
  }

  back.onclick = exitReplay.onclick = () => {
    if (replayOrigin) {
      player.pause();
      return request("end-replay", { fixtureNumber: replayOrigin.fixtureNumber });
    }
    if (!get("world-error").hidden) return finishWatched();
    hideMatch();
    window.scrollTo(0, 0);
    if (!cup.nextFixture) celebrateChampion(get("world-live"));
    (cup.nextFixture ? watch : get("world-stage")).focus();
  };

  function reset() {
    draft = cup = focusId = null;
    edited.clear();
    hideMatch();
    rounds = [];
    groupSelect.replaceChildren();
    get("world-standings").replaceChildren();
    get("world-schedule").replaceChildren();
    get("world-skills").replaceChildren();
    survivors = [];
    get("knockout-skills").replaceChildren();
    knockoutSort.value = "bracket";
    ties.setAttribute("aria-pressed", "false");
    get("world-record").setAttribute("aria-pressed", "true");
    get("world-live").hidden = true;
    get("world-format").hidden = false;
    frozen.clear();
    groups.replaceChildren();
    bracket.reset();
    get("world-live").classList.remove("champion");
    get("world-new").hidden = get("world-champion-actions").hidden = true;
    get("world-matchup").replaceChildren();
    setup.hidden = false;
    review.hidden = progress.hidden = get("world-error").hidden = true;
    updateFormat();
  }

  function accept(data, catalogue) {
    const visible = !get("cups-view").hidden && !get("world-view").hidden;
    if (["export", "preview", "restore"].includes(data.action)) {
      files.accept(data);
      if (data.action !== "restore" || data.fileError) return;
      // Clear any previous bracket and group selection only after successful validation.
      reset();
      setup.elements.size.value = data.size;
      setup.elements.rules.value = data.rules;
      setup.elements.mode.value = data.mode;
    }
    if (data.action === "watch-next" || data.action === "replay") return showMatch(data, visible);
    if (data.action === "end-replay") {
      const { button, fixtureNumber } = replayOrigin;
      hideMatch();
      if (visible) bracket.focusReplay(button, fixtureNumber);
      return;
    }
    if (data.action === "discard") {
      reset();
      setTeams(catalogue);
      if (visible) setup.querySelector(":checked").focus();
      return;
    }
    if (data.stage === "draft") {
      const groupChanged = data.action === "randomise-group" ||
        (data.action === "update-draw" && data.lineups.length < draft.lineups.length);
      const changedIndex = groupChanged
        ? data.groups.findIndex((ids, i) => ids.some((id, j) => draft.groups[i][j] !== id)) : -1;
      draft = data;
      updateTools();
      setup.hidden = true;
      review.hidden = false;
      const fresh = data.action === "setup" || data.action === "redraw";
      if (fresh) {
        edited.clear();
        groups.replaceChildren();
        filter.replaceChildren(new Option("All groups", ""), ...draft.groups.map((_, i) => new Option("Group " + (i + 1), i + 1)));
      }
      if (!draft.lineups.length) filter.value = "";
      if (data.action === "edit") edited.add(focusId);
      if (data.action === "choose") edited.delete(focusId);
      for (const id of edited) {
        if (!draft.lineups.some(slot => slot.id === id && slot.source === "private")) edited.delete(id);
      }
      updateFormat();
      setTeams(catalogue);
      if (!visible) return;
      if (fresh || !draft.lineups.length) {
        window.scrollTo(0, 0);
        get("world-review-title").focus();
      } else if (data.action === "fill-empty") {
        get("world-review-title").focus();
      } else if (changedIndex >= 0) {
        groups.children[changedIndex].querySelector(".world-empty, .world-randomise-group").focus();
      } else {
        const row = groups.querySelector('[data-id="' + focusId + '"]');
        if (data.action === "update-draw") row?.parentElement.querySelector(".world-change").focus();
        else row?.querySelector(data.action === "edit" ? ".world-edit" : "summary")?.focus();
      }
      return;
    }
    // Keep a newly finished group in view until the next fixture is played.
    // Knockout results leave the visitor's group selection alone.
    const starting = data.action === "start" || data.action === "restore";
    const viewed = starting ? (data.stage === "groups" ? data.currentRound - 1 : 0)
      : cup?.stage === "groups" ? cup.currentRound - 1 : Math.max(0, groupSelect.selectedIndex);
    cup = data;
    if (starting) {
      const lineups = data.lineups || draft.lineups;
      frozen = new Map(lineups.map(slot => [slot.name, structuredClone(slot)]));
      draft = null;
      setup.hidden = true;
      updateFormat();
      updateTools();
      groups.replaceChildren();
      setTeams(catalogue);
      review.hidden = true;
      progress.hidden = false;
      get("world-live").hidden = false;
      get("world-format").hidden = true;
    }
    renderProgress(viewed);
    if (data.action === "simulate-next" && data.stage === "groups") showRankChanges(get("world-standings"));
    if (data.action === "finish-watched") return allowReturn();
    if (visible && (starting || !cup.nextFixture)) {
      window.scrollTo(0, 0);
      if (!starting) celebrateChampion(get("world-live"));
      get("world-stage").focus();
    } else if (visible && cup.action.startsWith("simulate-")) {
      get("world-next").focus();
    }
  }

  const discardNote = "Cup-only edits will be lost. Changes saved to My Teams will stay.";
  get("clear-world").onclick = () => {
    const next = draft.groups.map(ids => ids.map(() => null));
    confirmAction("Clear all groups?", "Remove every team from all " + next.length + " groups. " + discardNote,
      "Clear all groups", "update-draw", { groups: next });
  };
  get("fill-world").onclick = () => request("fill-empty");
  get("change-world").onclick = () => confirmAction("Change setup?", discardNote, "Discard draw", "discard");
  get("redraw-world").onclick = () => confirmAction("Draw new groups?", "Replace every group with a fresh country draw. " + discardNote, "Redraw all", "redraw");
  get("start-world").onclick = () => request("start");
  watch.onclick = () => {
    if (cup?.nextFixture && viewer.hidden) request("watch-next", { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  get("world-next").onclick = event => {
    if (event.detail <= 1 && cup?.nextFixture) request("simulate-next", { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  get("world-round").onclick = event => {
    if (event.detail > 1 || !cup?.nextFixture) return;
    if (cup.stage === "knockout") {
      const round = cup.rounds[cup.currentRound - 1];
      const remaining = round.fixtures.filter(game => !game.score).length;
      confirmAction("Finish the round?", "Simulate " + remaining + (remaining === 1 ? " match" : " matches") +
        " in " + round.title + " and stop before the next round?", "Finish round", "simulate-round",
        { fixtureNumber: cup.nextFixture.fixtureNumber });
      return;
    }
    const group = rounds[cup.currentRound - 1];
    const count = group.fixtures.filter(game => !game.score).length;
    const stop = group === rounds.at(-1) ? "the knockouts" : "Group " + (cup.currentRound + 1);
    confirmAction("Finish " + group.title + "?", "Simulate " + count + (count === 1 ? " match" : " matches") +
      " in " + group.title + " and stop before " + stop + "?", "Finish group", "simulate-round",
      { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  get("world-groups-finish").onclick = () => {
    const count = rounds.flatMap(group => group.fixtures).filter(game => !game.score).length;
    confirmAction("Finish the group stage?", "Simulate all " + count +
      " remaining group matches and stop before the first knockout match?", "Finish group stage",
      "simulate-groups", { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  get("world-finish").onclick = () => confirmAction("Finish the World Cup?",
    "Simulate the remaining " + (cup.totalFixtures - cup.played) + " matches and reveal the champion?",
    "Finish cup", "finish-cup", { fixtureNumber: cup.nextFixture.fixtureNumber });
  get("replay-final").onclick = event => replay(cup.totalFixtures, event.currentTarget);
  get("world-new").onclick = get("close-world").onclick = () => confirmAction(cup.nextFixture ? "Abandon the World Cup?" : "Start a new World Cup?",
    "This removes the draw, lineups and results from this cup. My Teams will stay unchanged.",
    cup.nextFixture ? "Abandon cup" : "New cup", "discard");

  return {
    reset, setTeams, accept, updateTools, pause: player.pause, stop: player.stop,
    showError(action) {
      if (["export", "preview", "restore"].includes(action)) return files.fail();
      const error = get("world-error");
      error.hidden = false;
      if (action === "replay") replayOrigin = null;
      if (action === "finish-watched") {
        error.textContent = "Could not record full time. Retry to update the World Cup.";
        back.textContent = "Retry full time";
        back.disabled = false;
      } else {
        error.textContent = "Could not update the World Cup. Check the current fixture or lineup and try again.";
      }
      error.scrollIntoView({ block: "center" });
    },
  };
}
