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
    const badge = document.createElement("span");
    badge.className = "badge";
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    badge.append(image);
    showBadge(image, { badge: entry.badge || badgeFor(entry.id) });
    const label = document.createElement("span");
    label.textContent = entry.name;
    const detail = document.createElement("small");
    const category = entry.kind === "custom" ? "Imported team" : entry.continent || "Hogwarts";
    detail.textContent = current ? "Selected" : opponent ? "Opponent" : category;
    label.append(detail);
    button.append(badge, label);
    return button;
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    const code = "country:" + query.toUpperCase();
    const matches = catalogue.filter(entry =>
      (kind === "all" || kind === entry.kind) &&
      (entry.name.toLowerCase().includes(query) || entry.id === code));
    candidates = matches.filter(entry => !ids.includes(entry.id));
    randomTeam.disabled = !candidates.length;
    // Put exact codes first even when they occur in other names (e.g. CAN).
    const exact = matches.findIndex(entry => entry.id === code || entry.name.toLowerCase() === query);
    if (exact > 0) matches.unshift(matches.splice(exact, 1)[0]);
    options.replaceChildren(...matches.map(choice));
    if (exact >= 0) options.firstElementChild.dataset.exact = "true";
    options.scrollTop = 0;
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.textContent = "No teams found. Try another name or filter.";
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
