"use strict";

// Directory rows wrap their button in a list item. Picker rows are buttons.
function bindChoiceKeys(search, options) {
  // Each results grid has one Tab stop, even with the whole catalogue visible.
  function setCurrent(button) {
    if (!button || button.tabIndex === 0) return;
    const previous = options.querySelector('button[tabindex="0"]');
    if (previous) previous.tabIndex = -1;
    button.tabIndex = 0;
  }
  function focusChoice(button) {
    // An inactive window can change activeElement without firing focusin.
    setCurrent(button);
    button?.focus();
  }
  options.addEventListener("focusin", event => {
    if (event.target.matches("button")) setCurrent(event.target);
  });
  options.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = Array.from(options.querySelectorAll("button"));
    let index = buttons.indexOf(event.target);
    if (index < 0) return;
    const columns = getComputedStyle(options).gridTemplateColumns.split(" ").length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
    if (event.key === "Home") index = buttons.findIndex(b => !b.disabled);
    else if (event.key === "End") index = buttons.findLastIndex(b => !b.disabled);
    else if (Object.hasOwn(step, event.key)) {
      do { index += step[event.key]; } while (buttons[index]?.disabled);
    } else return;
    event.preventDefault();
    if (index < 0 && event.key === "ArrowUp") search.focus();
    else focusChoice(buttons[index]);
  });
  search.addEventListener("keydown", event => {
    if (event.isComposing || options.inert) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusChoice(options.querySelector("button:enabled"));
    } else if (event.key === "Enter") {
      const first = options.querySelector("button");
      if (first && (options.childElementCount === 1 || first.dataset.exact)) first.click();
    }
  });
  return () => {
    for (const button of options.querySelectorAll("button")) button.tabIndex = -1;
    setCurrent(options.querySelector("button:enabled"));
  };
}

// Team and badge pickers share search, filters and keyboard navigation.
function createChoiceList(dialog, choice, choose, onResults) {
  const search = dialog.querySelector("input[type=search]");
  const filters = dialog.querySelectorAll("[data-kind]");
  const options = dialog.querySelector(".choice-options");
  const resetKeys = bindChoiceKeys(search, options);
  let catalogue, kind;

  function render() {
    const { matches, hasExact } = searchTeams(catalogue, kind, search.value);
    options.replaceChildren(...matches.map(choice));
    resetKeys();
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
  }, select, matches => {
    get("badge-count").textContent = matches.length + (matches.length === 1 ? " badge" : " badges");
  });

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
  let selection;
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
    const current = entry.id === selection.current;
    const opponent = entry.id === selection.opponent;
    const group = selection.groups?.get(entry.id);
    const locked = !group && selection.groups && entry.players && entry.locked;
    button.dataset.id = entry.id;
    button.disabled = !!(current || opponent || locked);
    if (current) button.setAttribute("aria-current", "true");
    appendTeamLabel(button, entry, current ? "Selected" : opponent ? "Opponent"
      : group ? (selection.current ? "Swap · Group " : "Move from Group ") + group : locked ? "In play · Locked"
      : entry.cupLocked ? cupName(entry) + " · Lineup locked" : "");
    return button;
  }

  const open = createChoiceList(dialog, choice, choose, matches => {
    candidates = selection.groups
      ? matches.filter(entry => !selection.groups.has(entry.id) && !(entry.players && entry.locked))
      : matches.filter(entry => !ids.includes(entry.id));
    randomTeam.disabled = !candidates.length;
    document.getElementById("team-count").textContent = matches.length + (matches.length === 1 ? " team" : " teams");
  });

  function show(entries, context) {
    selection = context;
    document.getElementById("picker-title").textContent = context.title;
    document.getElementById("selection-note").textContent = context.note;
    dialog.querySelector('[data-kind="house"]').hidden = !!context.groups;
    dialog.querySelector('[data-kind="mine"]').hidden = !!context.temporary;
    dialog.querySelector('[data-kind="country"]').hidden = !!context.temporary;
    dialog.querySelector('[data-kind="all"]').textContent = context.temporary ? "Countries" : "All teams";
    open(entries);
  }

  changes.forEach((button, index) => button.addEventListener("click", () => {
    show(catalogue, {
      current: ids[index], opponent: ids[1 - index],
      title: index ? "Choose away team" : "Choose home team",
      note: document.getElementById("replay").hidden
        ? "Choose a team to see its lineup" : "Changing teams clears the match report",
      select(id) {
        const next = [...ids];
        next[index] = id;
        onSelect(next);
      },
    });
  }));

  function choose(id) {
    dialog.close();
    selection.select(id);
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
  return { setTeams, setBusy, show };
}
