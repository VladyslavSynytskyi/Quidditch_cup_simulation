"use strict";

function createWorldCupView(send, edit) {
  const get = id => document.getElementById(id);
  const setup = get("world-setup");
  const review = get("world-review");
  const progress = get("world-progress");
  const groups = get("world-groups");
  const filter = get("world-filter");
  const confirmation = get("world-confirm");
  let draft, cup, pending, focusId;
  let countries = new Map();
  let frozen = new Map();

  function request(action, fields = {}) {
    if (get("cups-view").inert) return;
    get("world-error").hidden = true;
    send({ type: "world-cup", action, cupId: draft?.cupId ?? cup?.cupId, ...fields });
  }

  function confirmAction(title, note, label, action, fields) {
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
    get("world-format").textContent = size + " countries · " + matches + " matches";
    get("world-title").textContent = draft || cup ? "World Cup · " + (fifa ? "FIFA" : "Cannon") : "World Cup";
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

  function countryRow(slot, open) {
    const entry = countries.get(slot.id);
    const linked = slot.source === "linked";
    const missing = slot.source === "missing";
    const saved = draft.mode === "mine" && entry.players;
    const row = element("details", "world-country");
    row.dataset.id = slot.id;
    row.dataset.source = slot.source;
    const summary = element("summary");
    const label = element("strong", "", slot.name);
    const source = missing ? "Choose a lineup" : linked ? (entry.locked ? "In match · Locked" : "My Teams")
      : saved ? (entry.locked ? "Saved team in play" : "Saved lineup available") : "Cup only";
    label.append(element("small", "", source));
    summary.append(cupCrest(slot), label);
    if (!missing) {
      const average = slot.players.reduce((sum, p) => sum + p.skill, 0) / slot.players.length;
      const rating = element("span", "world-rating", average.toFixed(1));
      rating.title = "Average skill";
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
    if (linked || missing) actions.append(chooseButton(slot, "private"));
    if (!linked && saved && !entry.locked) actions.append(chooseButton(slot, "linked"));
    row.append(actions);
    row.open = open || missing;
    return row;
  }

  function showGroups() {
    for (const card of groups.children) card.hidden = !!filter.value && card.dataset.group !== filter.value;
  }
  filter.onchange = showGroups;

  function setTeams(catalogue, releasedId) {
    countries = new Map(catalogue.filter(e => e.kind === "country").map(e => [e.id, e]));
    for (const country of countries.values()) country.cupLinked = false;
    if (!draft) return;
    const slots = new Map(draft.lineups.map(slot => [slot.id, slot]));
    const open = new Set([...groups.querySelectorAll("details[open]")].map(row => row.dataset.id));
    let linked = 0, available = 0, locked = false;
    for (const slot of draft.lineups) {
      const country = countries.get(slot.id);
      if (slot.source === "linked") {
        if (releasedId === slot.id || !country.players) {
          Object.assign(slot, { source: "missing", players: null, badge: null });
        } else {
          country.cupLinked = true;
          linked++;
          if (country.locked) locked = true;
          Object.assign(slot, { players: country.players, badge: country.badge });
        }
      } else if (country.players && !country.locked) available++;
    }
    const missing = draft.groups.findIndex(ids => ids.some(id => slots.get(id).source === "missing"));
    if (missing >= 0 && filter.value) filter.value = String(missing + 1);
    const cards = draft.groups.map((ids, i) => {
      const card = element("section", "card world-group");
      card.dataset.group = i + 1;
      const heading = element("div", "card-heading");
      heading.append(element("h3", "", "Group " + (i + 1)), element("span", "", "Avg. skill"));
      card.append(heading, ...ids.map(id => countryRow(slots.get(id), open.has(id))));
      return card;
    });
    groups.replaceChildren(...cards);
    showGroups();
    const mode = draft.mode === "temporary" ? "Temporary teams" : linked + " linked · " + available + " saved lineups available";
    get("world-summary").textContent = mode + ". Select a country to review its players.";
    get("start-world").disabled = missing >= 0 || locked;
    get("world-note").textContent = missing >= 0 ? "Choose a replacement in Group " + (missing + 1) + " before kickoff."
      : locked ? "Finish the exhibition or unlink the team in play before starting."
      : linked ? "Starting fixes all lineups and locks linked teams in My Teams and Exhibition until the cup ends."
      : "All lineups will be fixed for the duration of this cup.";
  }

  function participant(name) {
    const label = element("span", "cup-house");
    label.append(cupCrest(frozen.get(name)), name);
    return label;
  }

  function renderProgress() {
    const next = cup.nextFixture;
    const round = cup.rounds[cup.currentRound - 1];
    get("world-stage").textContent = next ? round.title : "World Cup champion";
    get("world-count").textContent = cup.played + " of " + cup.totalFixtures + " played";
    const matchup = get("world-matchup");
    if (next) matchup.replaceChildren(participant(next.team1), element("span", "cup-vs", "vs"), participant(next.team2));
    else matchup.replaceChildren(participant(cup.champion));
    get("world-next").hidden = !next;
    get("world-finish").hidden = cup.totalFixtures - cup.played <= 1;
    get("close-world").textContent = next ? "Abandon cup" : "New cup";
    const last = cup.rounds.flatMap(r => r.fixtures).filter(game => game.score).at(-1);
    get("world-last").textContent = last ? "Full time · " + last.team1 + " " + last.score.join(" – ") + " " + last.team2
      : cup.lockedIds.length ? "Linked countries are locked until the cup ends." : "Your teams are ready for kickoff.";
    const results = [];
    for (const r of cup.rounds) {
      const played = r.fixtures.filter(game => game.score);
      if (!played.length) continue;
      const block = element("details", "card");
      block.append(element("summary", "", r.title + " · " + played.length + " played"));
      for (const game of played) {
        const row = element("div", "world-result");
        row.append(participant(game.team1), element("strong", "", game.score.join(" – ")), participant(game.team2));
        if (game.winner && game.score[0] === game.score[1]) {
          row.append(element("small", "", game.winner + " advances with the Snitch"));
        }
        block.append(row);
      }
      results.push(block);
    }
    get("world-results").replaceChildren(...results);
  }

  function reset() {
    draft = cup = focusId = null;
    frozen.clear();
    groups.replaceChildren();
    get("world-results").replaceChildren();
    get("world-matchup").replaceChildren();
    setup.hidden = false;
    review.hidden = progress.hidden = get("world-error").hidden = true;
    updateFormat();
  }

  function accept(data, catalogue) {
    const visible = !get("cups-view").hidden && !get("world-view").hidden;
    if (data.action === "discard") {
      reset();
      setTeams(catalogue);
      if (visible) setup.querySelector(":checked").focus();
      return;
    }
    if (data.stage === "draft") {
      draft = data;
      setup.hidden = true;
      review.hidden = false;
      const fresh = data.action === "setup" || data.action === "redraw";
      if (fresh) {
        groups.replaceChildren();
        filter.replaceChildren(new Option("All groups", ""), ...draft.groups.map((_, i) => new Option("Group " + (i + 1), i + 1)));
      }
      updateFormat();
      setTeams(catalogue);
      if (!visible) return;
      if (fresh) {
        window.scrollTo(0, 0);
        get("world-review-title").focus({ preventScroll: true });
      } else {
        const row = groups.querySelector('[data-id="' + focusId + '"]');
        row?.querySelector(data.action === "edit" ? ".world-edit" : "summary")?.focus({ preventScroll: true });
      }
      return;
    }
    cup = data;
    if (draft) {
      frozen = new Map(draft.lineups.map(slot => [slot.name, structuredClone(slot)]));
      draft = null;
      groups.replaceChildren();
      setTeams(catalogue);
      review.hidden = true;
      progress.hidden = false;
    }
    renderProgress();
    if (visible && (data.action === "start" || !cup.nextFixture)) {
      window.scrollTo(0, 0);
      get("world-stage").focus({ preventScroll: true });
    }
  }

  const discardNote = "Cup-only edits will be lost. Changes saved to My Teams will stay.";
  get("change-world").onclick = () => confirmAction("Change setup?", discardNote, "Discard draw", "discard");
  get("redraw-world").onclick = () => confirmAction("Draw new groups?", "All countries will be drawn again. " + discardNote, "Redraw groups", "redraw");
  get("start-world").onclick = () => request("start");
  get("world-next").onclick = event => {
    if (event.detail <= 1 && cup?.nextFixture) request("simulate-next", { fixtureNumber: cup.nextFixture.fixtureNumber });
  };
  get("world-finish").onclick = () => confirmAction("Finish the World Cup?",
    "Simulate the remaining " + (cup.totalFixtures - cup.played) + " matches and reveal the champion?",
    "Finish cup", "finish-cup", { fixtureNumber: cup.nextFixture.fixtureNumber });
  get("close-world").onclick = () => confirmAction(cup.nextFixture ? "Abandon the World Cup?" : "Start a new World Cup?",
    "This removes the draw, lineups and results from this cup. My Teams will stay unchanged.",
    cup.nextFixture ? "Abandon cup" : "New cup", "discard");

  return {
    reset, setTeams, accept,
    showError() {
      const error = get("world-error");
      error.hidden = false;
      error.textContent = "Could not update the World Cup. Check your lineup choices and try again.";
      error.scrollIntoView({ block: "center" });
    },
  };
}
