"use strict";

function createTeamPicker(onSelect) {
  const dialog = document.getElementById("picker");
  const search = document.getElementById("team-search");
  const filters = dialog.querySelectorAll("[data-kind]");
  const options = document.getElementById("team-options");
  const changes = document.querySelectorAll(".change-team");
  const randomTeam = document.getElementById("random-team");
  const shuffle = document.getElementById("shuffle");
  let catalogue;
  let ids;
  let side;
  let kind;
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
    appendTeamLabel(button, entry, current ? "Selected" : opponent ? "Opponent" : "");
    return button;
  }

  function render() {
    const { matches, hasExact } = searchTeams(catalogue, kind, search.value);
    candidates = matches.filter(entry => !ids.includes(entry.id));
    randomTeam.disabled = !candidates.length;
    options.replaceChildren(...matches.map(choice));
    if (hasExact) options.firstElementChild.dataset.exact = "true";
    options.scrollTop = 0;
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.textContent = kind === "mine" && !search.value.trim()
        ? "Create or import teams from the Teams tab."
        : "No teams found. Try another name or filter.";
      options.append(empty);
    }
    document.getElementById("team-count").textContent = matches.length + (matches.length === 1 ? " team" : " teams");
  }

  function filterBy(value) {
    kind = value;
    for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.kind === kind));
    render();
  }

  changes.forEach((button, index) => button.addEventListener("click", () => {
    side = index;
    document.getElementById("picker-title").textContent = index ? "Choose away team" : "Choose home team";
    document.getElementById("selection-note").textContent = document.getElementById("replay").hidden
      ? "Choose a team to see its lineup" : "Changing teams clears the match report";
    search.value = "";
    filterBy("all");
    dialog.showModal();
  }));
  for (const button of filters) button.addEventListener("click", () => filterBy(button.dataset.kind));
  search.addEventListener("input", render);
  search.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      options.querySelector("button:enabled")?.focus();
    } else if (event.key === "Enter" && !event.isComposing) {
      options.querySelector("button:enabled:is(:only-child, [data-exact])")?.click();
    }
  });
  function choose(id) {
    const next = [...ids];
    next[side] = id;
    dialog.close();
    onSelect(next);
  }

  function draw(pool) {
    return pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id;
  }

  options.addEventListener("click", event => {
    const button = event.target.closest("button:enabled");
    if (button) choose(button.dataset.id);
  });
  randomTeam.addEventListener("click", () => choose(draw(candidates)));
  dialog.addEventListener("close", () => {
    if (!dialog.open) options.replaceChildren();
  });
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
