"use strict";

function cupCrest(slot) {
  const badge = element("span", "badge");
  const image = new Image();
  image.alt = "";
  showBadge(image, { badge: badgeFor(slot.id, slot.badge) });
  badge.append(image);
  return badge;
}

function cupRecord(name, fixtures) {
  let won = 0, drawn = 0, lost = 0;
  for (const game of fixtures) {
    const side = [game.team1, game.team2].indexOf(name);
    if (!game.score || side < 0) continue;
    // Knockouts have an explicit winner even when the scores are level.
    const margin = game.score[side] - game.score[1 - side];
    if (game.winner === name || margin > 0) won++;
    else if (!game.winner && margin === 0) drawn++;
    else lost++;
  }
  return { won, drawn, lost };
}

function championRecord(name, fixtures) {
  const { won, drawn, lost } = cupRecord(name, fixtures);
  return won + " won · " + drawn + " drawn · " + lost + " lost";
}

// Only a newly completed cup gets an entrance, never a restore or a replay.
function celebrateChampion(stage) {
  if (document.hidden || document.documentElement.dataset.motion !== "standard" || !stage.getClientRects().length) return;
  stage.querySelector(".badge").animate([
    { transform: "translateY(6px) scale(.96)" }, { transform: "none" },
  ], { duration: 620, easing: "ease-out" });
}

function rankCell(rank, previous) {
  const cell = element("td", "rank", rank);
  if (!previous || previous === rank) return cell;
  const up = previous > rank;
  const change = element("span", "rank-change " + (up ? "up" : "down"),
    (up ? "↑" : "↓") + Math.abs(previous - rank));
  change.title = (up ? "Up" : "Down") + " from position " + previous + " after the latest match";
  change.setAttribute("role", "img");
  change.setAttribute("aria-label", change.title);
  cell.append(change);
  return cell;
}

// Keep the table in its final order. Only the small movement indicators shift.
function showRankChanges(table) {
  if (document.hidden || document.documentElement.dataset.motion !== "standard" || !table.getClientRects().length) return;
  for (const change of table.querySelectorAll(".rank-change")) {
    const distance = change.classList.contains("up") ? 4 : -4;
    change.animate([{ transform: "translateY(" + distance + "px)" }, { transform: "translateY(0)" }],
      { duration: 250, easing: "ease-out" });
  }
}

function stopCupMotion(view) {
  for (const change of view.querySelectorAll(".rank-change, .cup-banner .champion .badge")) {
    for (const motion of change.getAnimations()) motion.cancel();
  }
}

document.addEventListener("reducemotion", () => stopCupMotion(document));

function createCupView(send, edit, files, pauseWorld) {
  const get = id => document.getElementById(id);
  const setup = get("cup-setup");
  const review = get("cup-review");
  const discard = get("discard-cup");
  const dashboard = get("cup-dashboard");
  const stage = get("cup-stage");
  const start = get("start-cup");
  const simulate = get("simulate-next");
  const watch = get("watch-next");
  const finish = get("finish-cup");
  const newCup = get("new-cup");
  const viewer = get("cup-viewer");
  const player = createCupPlayer(finishWatched, {
    viewer, prefix: "cup-game-", titleId: "watch-title", backId: "back-to-cup",
  });
  const back = get("back-to-cup");
  const exitReplay = get("exit-replay");
  const choices = new Map();
  let houses = [];
  let draft;
  let cup;
  let focusHouse;
  let activeReplay;
  const updateTools = files.connect("cup", request, () => cup, () => !!draft || !viewer.hidden);

  function showFormat(world) {
    if (world) player.pause();
    else pauseWorld();
    get("match-update").textContent = "";
    get("show-house").setAttribute("aria-pressed", String(!world));
    get("show-world").setAttribute("aria-pressed", String(world));
    get("house-view").hidden = world;
    get("world-view").hidden = !world;
    const worldTitle = get("world-viewer").hidden ? "world-title" : "world-watch-title";
    get("cups-view").setAttribute("aria-labelledby", world ? worldTitle : viewer.hidden ? "cup-title" : "watch-title");
  }
  get("show-house").onclick = () => showFormat(false);
  get("show-world").onclick = () => showFormat(true);

  function request(action, fields = {}) {
    if (get("cups-view").inert) return;
    if (!viewer.hidden && action !== "finish-watched" && action !== "end-replay") return;
    get("cup-error").hidden = true;
    send({ type: "cup", action, cupId: cup?.cupId ?? draft?.cupId, ...fields });
  }

  function houseCard(slot) {
    const card = element("article", "card house-card");
    card.dataset.id = slot.id;
    const heading = element("div", "house-heading");
    heading.append(cupCrest(slot), element("h3", "", slot.name));
    if (slot.players) heading.append(teamRatingLabel(slot.players));
    card.append(heading);
    return card;
  }

  function renderChoices() {
    const mine = setup.elements.mode.value === "mine";
    const cards = houses.map(house => {
      const available = mine && house.players && !house.exhibitionLocked;
      const linked = available && choices.get(house.id) !== false;
      const card = houseCard(linked ? house : { id: house.id, name: house.name });
      if (available) {
        const label = element("label", "house-choice");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = linked;
        check.value = house.id;
        check.setAttribute("aria-label", "Use saved " + house.name + " lineup");
        check.addEventListener("change", () => {
          choices.set(house.id, check.checked);
          renderChoices();
          setup.querySelector('[value="' + house.id + '"]').focus({ preventScroll: true });
        });
        label.append(check, house.cupLocked ? "Use saved lineup · World Cup locked" : "Use saved lineup");
        card.append(label);
      } else {
        const locked = mine && house.players && house.locked;
        card.append(element("span", "house-choice", locked ? "Fresh lineup · Saved team in play" : "Fresh lineup"));
      }
      return card;
    });
    get("cup-choices").replaceChildren(...cards);
    const saved = houses.some(h => h.players);
    get("cup-note").textContent = !mine ? "Your saved teams and Exhibition lineups stay unchanged."
      : saved ? "Checked houses share edits with My Teams. The others get fresh lineups."
      : "No houses saved yet. You can save any of the four after reviewing them.";
  }

  function reviewCard(slot) {
    const card = houseCard(slot);
    const house = houses.find(h => h.id === slot.id);
    const linked = slot.source === "linked";
    const actions = element("div", "house-actions");
    if (slot.source === "missing") {
      card.append(element("p", "house-missing", "The saved team was removed or renamed. Choose a replacement."));
      for (const source of ["private", "linked"]) {
        if (source === "linked" && (!house.players || house.exhibitionLocked)) continue;
        const button = element("button", "", source === "linked" ? "Use saved lineup" : "Generate lineup");
        button.onclick = () => {
          focusHouse = slot.id;
          request("choose", { id: slot.id, source });
        };
        actions.append(button);
      }
    } else {
      const button = element("button", "cup-edit", "Edit lineup");
      button.setAttribute("aria-label", "Edit cup lineup for " + slot.name);
      button.setAttribute("aria-haspopup", "dialog");
      button.disabled = linked && !!house.locked;
      button.onclick = () => {
        focusHouse = slot.id;
        edit(slot, draft.mode, fields => request("edit", fields));
      };
      const source = linked && house.cupLocked ? "World Cup · Locked" : button.disabled ? "In match · Locked" : linked ? "My Teams" : "Cup only";
      card.append(element("span", "house-source", source), playerList(slot));
      actions.append(button);
    }
    card.append(actions);
    return card;
  }

  function setTeams(catalogue, releasedId) {
    houses = catalogue.filter(entry => entry.kind === "house");
    if (releasedId) choices.delete(releasedId);
    for (const house of houses) house.houseLinked = false;
    if (cup) return;
    if (!draft) return renderChoices();
    for (const slot of draft.lineups) {
      if (slot.source !== "linked") continue;
      const house = houses.find(h => h.id === slot.id);
      if (releasedId === slot.id || !house.players) {
        Object.assign(slot, { source: "missing", players: null, badge: null });
      } else {
        house.houseLinked = true;
        Object.assign(slot, { players: house.players, badge: house.badge });
      }
    }
    get("cup-summary").textContent = draft.mode === "temporary"
      ? "Temporary teams · All four lineups stay in this cup."
      : "Edits to saved houses also update My Teams. You can save a new house from its lineup editor.";
    get("cup-lineups").replaceChildren(...draft.lineups.map(reviewCard));
    const missing = draft.lineups.some(slot => slot.source === "missing");
    const linked = houses.filter(h => h.houseLinked);
    const locked = linked.some(h => h.exhibitionLocked);
    start.disabled = missing || locked;
    get("kickoff-note").textContent = missing ? "Fill every house slot before starting."
      : locked ? "Finish the exhibition before starting with a linked house in play."
      : linked.length ? "Starting fixes all four lineups and locks linked houses in Teams and Exhibition until the cup ends."
      : "All four lineups will be fixed for the duration of this cup.";
  }

  function houseLabel(name) {
    const slot = cup.lineups.find(h => h.name === name);
    const label = element("span", "cup-house");
    label.append(cupCrest(slot), name);
    return label;
  }

  function renderStandings() {
    const rows = cup.standings.map((row, i) => {
      const tr = document.createElement("tr");
      if (row.name === cup.champion) tr.className = "champion";
      const house = document.createElement("th");
      house.scope = "row";
      house.append(houseLabel(row.name));
      tr.append(rankCell(i + 1, cup.previousRanks[row.name]), house);
      const { won, drawn, lost } = cupRecord(row.name, cup.schedule);
      const diff = row.diff > 0 ? "+" + row.diff : row.diff;
      for (const value of [won + drawn + lost, won, drawn, lost, diff, row.points]) {
        tr.append(element("td", "", value));
      }
      return tr;
    });
    get("cup-standings").replaceChildren(...rows);
  }

  function renderDashboard() {
    const { nextFixture: next, schedule, champion, lockedIds } = cup;
    const matchup = get("cup-matchup");
    const count = schedule.filter(game => game.score).length;
    get("cup-progress").textContent = count + " of " + schedule.length + " played";
    const last = schedule[count - 1];
    get("cup-last").hidden = !last || !next;
    get("cup-last").textContent = last
      ? "Full time · " + last.team1 + " " + last.score.join(" – ") + " " + last.team2 : "";
    get("cup-title").textContent = next ? "House Cup · Match " + next.fixtureNumber + " of " + schedule.length
      : "House Cup champion";
    const record = get("champion-record");
    stage.classList.toggle("champion", !next);
    record.hidden = get("house-record").hidden = get("view-standings").hidden = !!next;
    get("standings-title").textContent = next ? "Standings" : "Final standings";
    if (next) {
      matchup.removeAttribute("aria-describedby");
      matchup.replaceChildren(houseLabel(next.team1), element("span", "cup-vs", "vs"), houseLabel(next.team2));
    } else {
      matchup.setAttribute("aria-describedby", "house-record champion-record");
      matchup.replaceChildren(houseLabel(champion));
      get("house-record").textContent = championRecord(champion, schedule);
      const { points, scored, conceded } = cup.standings[0];
      record.textContent = points + " points · " + scored + " scored · " + conceded + " conceded";
    }
    watch.hidden = simulate.hidden = !next;
    finish.hidden = schedule.length - count <= 1;
    newCup.hidden = !!next;
    get("close-cup").hidden = !next || !viewer.hidden;
    get("cup-lock-note").textContent = lockedIds.length
      ? "Linked houses stay locked in Teams and Exhibition until the cup ends."
      : next ? "These lineups are fixed for this cup only." : "All six matches are complete.";
    renderStandings();
    const fixtures = schedule.map(game => {
      const row = element("li", "cup-game");
      const current = game.fixtureNumber === next?.fixtureNumber;
      if (current) row.setAttribute("aria-current", "step");
      const score = game.score ? game.score.join(" – ") : current ? "Next" : "vs";
      row.append(element("span", "cup-number", game.fixtureNumber), houseLabel(game.team1),
        element("span", "cup-score", score), houseLabel(game.team2));
      if (game.score) row.append(cupReplayButton(game, fixtureNumber => request("replay", { fixtureNumber })));
      return row;
    });
    get("cup-schedule").replaceChildren(...fixtures);
  }

  function showDashboard(data) {
    const starting = data.action === "start" || data.action === "restore";
    // Keep the kickoff badges and players even after full time releases the shared teams.
    const lineups = data.lineups || (starting ? structuredClone(draft.lineups) : cup.lineups);
    const { cupId, schedule, standings, previousRanks, nextFixture, champion, lockedIds } = data;
    cup = { cupId, schedule, standings, previousRanks, nextFixture, champion, lockedIds, lineups };
    if (starting) {
      draft = null;
      setup.hidden = true;
      get("cup-squads").open = false;
      updateTools();
      for (const house of houses) house.houseLinked = false;
      review.hidden = get("cup-format").hidden = true;
      dashboard.hidden = stage.hidden = false;
      get("cup-lineups").replaceChildren();
      const selected = data.selectedIds ?? lockedIds;
      get("frozen-lineups").replaceChildren(...lineups.map(slot => {
        const card = houseCard(slot);
        const source = selected.includes(slot.id) ? "From My Teams" : "Cup only";
        card.append(element("span", "house-source", source), playerList(slot));
        return card;
      }));
    }
    renderDashboard();
    if (data.action === "simulate-next" && cup.nextFixture) showRankChanges(get("cup-standings"));
    if (data.action === "finish-watched") {
      back.disabled = false;
      if (!get("cups-view").hidden) back.focus();
      return;
    }
    if (get("cups-view").hidden) return;
    if (!starting && !cup.nextFixture) celebrateChampion(stage);
    if (starting || !cup.nextFixture) window.scrollTo(0, 0);
    (cup.nextFixture ? simulate : get("cup-matchup")).focus();
  }

  function showMatch({ action, recording, fixtureNumber }) {
    const replay = action === "replay";
    stopCupMotion(get("house-view"));
    viewer.hidden = false;
    updateTools();
    get("cup-banner").hidden = get("close-cup").hidden = true;
    watch.disabled = simulate.disabled = finish.disabled = back.disabled = true;
    exitReplay.hidden = !replay;
    const schedule = get("cup-schedule");
    // Hide the recorded score during a replay and restore focus to its row on return.
    dashboard.hidden = replay;
    if (replay) {
      activeReplay = { fixtureNumber, button: schedule.children[fixtureNumber - 1].querySelector(".cup-replay") };
    } else {
      schedule.querySelector('[aria-current] .cup-score').textContent = "In play";
    }
    get("watch-title").textContent = (replay ? "Replay" : "House Cup") + " · Match " + fixtureNumber + " of " + cup.schedule.length;
    get("cups-view").setAttribute("aria-labelledby", "watch-title");
    const teams = [recording.team1, recording.team2].map(name => cup.lineups.find(slot => slot.name === name));
    player.prepare(teams, cup.lineups);
    if (!get("cups-view").hidden) window.scrollTo(0, 0);
    player.play(recording, replay);
  }

  function finishWatched() {
    if (activeReplay) {
      exitReplay.hidden = true;
      back.disabled = false;
      if (!get("cups-view").hidden) back.focus();
      return;
    }
    back.disabled = true;
    request("finish-watched", { fixtureNumber: cup.nextFixture.fixtureNumber });
  }

  function hideMatch() {
    player.stop();
    viewer.hidden = true;
    updateTools();
    activeReplay = null;
    exitReplay.hidden = true;
    get("cups-view").setAttribute("aria-labelledby", "cup-title");
    get("watch-title").textContent = "";
    get("cup-banner").hidden = false;
    get("close-cup").hidden = !cup?.nextFixture;
    watch.disabled = simulate.disabled = finish.disabled = false;
    back.textContent = "Back to cup";
  }

  function clearCup() {
    hideMatch();
    cup = null;
    draft = null;
    updateTools();
    dashboard.hidden = stage.hidden = review.hidden = true;
    setup.hidden = get("cup-format").hidden = false;
    stage.classList.remove("champion");
    get("house-record").hidden = get("champion-record").hidden = get("view-standings").hidden = newCup.hidden = true;
    get("cup-title").textContent = "House Cup";
    get("cup-squads").open = false;
    for (const id of ["cup-lineups", "frozen-lineups", "cup-standings", "cup-schedule", "cup-matchup", "cup-last", "house-record", "champion-record"]) {
      get(id).replaceChildren();
    }
  }

  function accept(data, catalogue) {
    if (data.action === "export" || data.action === "preview" || data.action === "restore") {
      files.accept(data);
      if (data.action !== "restore" || data.fileError) return;
    }
    if (data.action === "watch-next" || data.action === "replay") return showMatch(data);
    if (data.action === "end-replay") {
      const origin = activeReplay.button;
      hideMatch();
      dashboard.hidden = false;
      if (!get("cups-view").hidden) origin.focus();
      return;
    }
    if (data.schedule) return showDashboard(data);
    if (data.action === "discard") clearCup();
    else draft = { cupId: data.cupId, mode: data.mode, lineups: data.lineups };
    updateTools();
    setup.hidden = !!draft;
    review.hidden = !draft;
    setTeams(catalogue);
    if (get("cups-view").hidden) return;
    if (!draft) setup.querySelector(":checked").focus();
    else if (data.action === "setup") get("cup-review-title").focus();
    else get("cup-lineups").querySelector('[data-id="' + focusHouse + '"] button')?.focus();
  }

  for (const mode of setup.elements.mode) mode.addEventListener("change", renderChoices);
  setup.addEventListener("submit", event => {
    event.preventDefault();
    const linkedIds = Array.from(setup.querySelectorAll("input[type=checkbox]:checked"), input => input.value);
    request("setup", { mode: setup.elements.mode.value, linkedIds });
  });
  start.onclick = () => request("start");
  get("view-standings").onclick = () => {
    get("standings-title").focus({ preventScroll: true });
    dashboard.scrollIntoView({ block: "start" });
  };
  watch.onclick = () => {
    if (cup?.nextFixture) request("watch-next", { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  back.onclick = exitReplay.onclick = event => {
    if (activeReplay) {
      player.pause();
      return request("end-replay", { fixtureNumber: activeReplay.fixtureNumber });
    }
    if (event.currentTarget === exitReplay) return;
    if (!get("cup-error").hidden) return finishWatched();
    hideMatch();
    window.scrollTo(0, 0);
    if (!cup.nextFixture) celebrateChampion(stage);
    (cup.nextFixture ? watch : get("cup-matchup")).focus();
  };
  simulate.onclick = event => {
    // The worker can reply between the two clicks of a double click.
    if (event.detail <= 1 && cup?.nextFixture) request("simulate-next", { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  function finishCup() {
    request("finish-cup", { fixtureNumber: cup.nextFixture.fixtureNumber, confirmed: true });
  }
  finish.onclick = () => {
    if (!viewer.hidden || !cup?.nextFixture || get("cups-view").inert) return;
    if (!cupPrompts.checked) return finishCup();
    const remaining = cup.schedule.length - cup.nextFixture.fixtureNumber + 1;
    get("finish-note").textContent = "Simulate the remaining " + remaining +
      " matches now and reveal the champion? You can replay every match afterwards.";
    get("finish-dialog").showModal();
  };
  get("finish-dialog").addEventListener("submit", event => {
    if (event.submitter.value === "finish") finishCup();
  });
  function confirmDiscard() {
    if (draft && !cupPrompts.checked) return request("discard", { confirmed: true });
    const action = !cup ? "Change setup" : cup.nextFixture ? "Abandon cup" : "Start a new cup";
    get("discard-title").textContent = action + "?";
    get("confirm-discard").textContent = cup ? action : "Discard setup";
    get("discard-note").textContent = !cup
      ? "This discards the cup-only lineups. Changes already saved to My Teams will stay."
      : "This removes the cup, its replays and private lineups. My Teams and Exhibition will stay unchanged.";
    discard.showModal();
  }
  get("reset-cup").onclick = get("close-cup").onclick = newCup.onclick = confirmDiscard;
  discard.addEventListener("submit", event => {
    if (event.submitter.value === "discard") request("discard", { confirmed: true });
  });
  return {
    setTeams, accept, pause: player.pause, stop: player.stop,
    reset() {
      choices.clear();
      clearCup();
      showFormat(false);
      get("cup-error").hidden = true;
    },
    setBusy(value) {
      get("cups-view").inert = value;
      updateTools();
    },
    showError(action) {
      if (["export", "preview", "restore"].includes(action)) return files.fail();
      const error = get("cup-error");
      error.hidden = false;
      if (action === "finish-watched") {
        error.textContent = "Could not record full time. Retry to update the standings.";
        back.textContent = "Retry full time";
        back.disabled = false;
      } else {
        error.textContent = "Could not update the cup. Check the current fixture and try again.";
      }
    },
  };
}
