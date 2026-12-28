"use strict";

// Directory rows wrap their button in a list item. Picker rows are buttons.
function bindChoiceKeys(search, options) {
  search.addEventListener("keydown", event => {
    if (event.isComposing || options.inert) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      options.querySelector("button:enabled")?.focus();
    } else if (event.key === "Enter") {
      const first = options.querySelector("button");
      if (first && (options.childElementCount === 1 || first.dataset.exact)) first.click();
    }
  });
}

// Team and badge pickers share search, filters and keyboard navigation.
function createChoiceList(dialog, choice, choose, onResults) {
  const search = dialog.querySelector("input[type=search]");
  const filters = dialog.querySelectorAll("[data-kind]");
  const options = dialog.querySelector(".choice-options");
  let catalogue, kind;

  function render() {
    const { matches, hasExact } = searchTeams(catalogue, kind, search.value);
    options.replaceChildren(...matches.map(choice));
    if (hasExact) options.firstElementChild.dataset.exact = "true";
    options.scrollTop = 0;
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.textContent = kind === "mine" && !search.value.trim()
        ? "Create or import teams from the Teams tab."
        : "No " + (dialog.id === "picker" ? "teams" : "badges") + " found. Try another name or filter.";
      options.append(empty);
    }
    onResults?.(matches);
  }

  function filterBy(value) {
    kind = value;
    for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.kind === kind));
    render();
  }

  for (const button of filters) button.addEventListener("click", () => filterBy(button.dataset.kind));
  search.addEventListener("input", render);
  bindChoiceKeys(search, options);
  options.addEventListener("click", event => {
    const button = event.target.closest("button:enabled");
    if (button) choose(button.dataset.id);
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) options.replaceChildren();
  });
  return entries => {
    catalogue = entries;
    search.value = "";
    filterBy("all");
    dialog.showModal();
  };
}

function createBadgePicker(choose) {
  const get = id => document.getElementById(id);
  const dialog = get("badge-picker");
  let selected;

  function select(id) {
    choose(id);
    dialog.close();
  }

  const showChoices = createChoiceList(dialog, entry => {
    const button = document.createElement("button");
    button.dataset.id = entry.id;
    if (entry.id === selected) button.setAttribute("aria-current", "true");
    appendTeamLabel(button, entry);
    return button;
  }, select);

  function open(catalogue, defaultId, current) {
    // Original artwork remains available even when a team uses a different badge.
    const artwork = catalogue.filter(e => e.kind !== "custom")
      .map(({ id, name, kind, continent }) => ({ id, name, kind, continent }));
    selected = current || defaultId;
    showBadge(get("default-badge"), { badge: badgeFor(defaultId) });
    showChoices(artwork);
  }

  get("restore-badge").addEventListener("click", () => select(undefined));
  get("upload-badge").addEventListener("click", () => {
    dialog.close();
    get("badge-file").click();
  });
  return { open };
}

function createTeamPicker(onSelect) {
  const dialog = document.getElementById("picker");
  const changes = document.querySelectorAll(".change-team");
  const randomTeam = document.getElementById("random-team");
  const shuffle = document.getElementById("shuffle");
  let catalogue;
  let ids;
  let side;
  let candidates;

  function setTeams(teams, entries) {
    catalogue = entries;
    ids = teams.map(team => teamIdentity(team, catalogue).id);
    changes.forEach((button, index) => {
      button.setAttribute("aria-label", "Change team, " + (index ? "away" : "home") + ", " + teams[index].name);
    });
  }

  function choice(entry) {
    const button = document.createElement("button");
    const current = entry.id === ids[side];
    const opponent = entry.id === ids[1 - side];
    button.dataset.id = entry.id;
    button.disabled = current || opponent;
    if (current) button.setAttribute("aria-current", "true");
    appendTeamLabel(button, entry, current ? "Selected" : opponent ? "Opponent" : entry.cupLocked ? cupName(entry) + " · Lineup locked" : "");
    return button;
  }

  const open = createChoiceList(dialog, choice, choose, matches => {
    candidates = matches.filter(entry => !ids.includes(entry.id));
    randomTeam.disabled = !candidates.length;
    document.getElementById("team-count").textContent = matches.length + (matches.length === 1 ? " team" : " teams");
  });

  changes.forEach((button, index) => button.addEventListener("click", () => {
    side = index;
    document.getElementById("picker-title").textContent = index ? "Choose away team" : "Choose home team";
    document.getElementById("selection-note").textContent = document.getElementById("replay").hidden
      ? "Choose a team to see its lineup" : "Changing teams clears the match report";
    open(catalogue);
  }));

  function choose(id) {
    const next = [...ids];
    next[side] = id;
    dialog.close();
    onSelect(next);
  }

  function draw(pool) {
    return pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id;
  }

  randomTeam.addEventListener("click", () => choose(draw(candidates)));
  shuffle.addEventListener("click", () => {
    const pool = catalogue.filter(entry => !ids.includes(entry.id));
    onSelect([draw(pool), draw(pool)]);
  });

  function setBusy(busy) {
    for (const button of changes) button.disabled = busy;
    shuffle.disabled = busy;
  }
  return { setTeams, setBusy };
}
