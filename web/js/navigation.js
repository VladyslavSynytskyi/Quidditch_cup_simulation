"use strict";

function createNavigation(pauseMatch, pauseCup, editTeam) {
  const get = id => document.getElementById(id);
  const links = get("main-nav").querySelectorAll("a");
  const directory = get("teams-view");
  const exhibition = get("exhibition-view");
  const cups = get("cups-view");
  const search = get("directory-search");
  const kind = get("directory-kind");
  const resetKeys = bindChoiceKeys(search, get("directory"));
  const title = document.title;
  let catalogue;

  function renderTeams() {
    const { matches, hasExact } = searchTeams(catalogue, kind.value, search.value);
    const cards = matches.map((entry, index) => {
      const row = document.createElement("li");
      row.dataset.id = entry.id;
      const button = document.createElement("button");
      if (hasExact && !index) button.dataset.exact = "true";
      button.className = "card";
      button.disabled = !!entry.locked;
      button.title = entry.cupLocked ? "Finish the " + cupName(entry) + " to edit this team"
        : entry.locked ? "Finish the match to edit this team" : entry.players ? "Edit team" : "Create team";
      button.setAttribute("aria-haspopup", "dialog");
      button.addEventListener("click", () => editTeam(entry));
      appendTeamLabel(button, entry, entry.cupLocked ? cupName(entry) + " · Locked" : entry.locked ? "In match · Locked" : "");
      row.append(button);
      return row;
    });
    get("directory").replaceChildren(...cards);
    resetKeys();
    const empty = get("directory-empty");
    empty.hidden = matches.length > 0;
    empty.textContent = kind.value === "mine" && !search.value.trim()
      ? "No saved teams yet. Create a team, choose a country or house, or import a team file."
      : "No teams found. Try another name or filter.";
    get("directory-note").textContent = kind.value === "mine"
      ? "Saved for this session. Export your teams before reloading."
      : "Select a team to edit its lineup or add it to My Teams.";
    get("directory-count").textContent = matches.length + (matches.length === 1 ? " team" : " teams");
  }

  function showPage() {
    if (!catalogue) return; // Startup will read the latest URL when the worker is ready.
    const active = location.hash === "#teams" ? directory : location.hash === "#cups" ? cups : exhibition;
    if (active !== exhibition) pauseMatch();
    if (active !== cups) pauseCup();
    const modal = document.querySelector("dialog[open]");
    if (modal) {
      // Back and Forward should never discard an open draft.
      modal.addEventListener("close", showPage, { once: true });
      return;
    }
    if (!active.hidden) return;
    get("match-update").textContent = "";
    for (const page of [exhibition, directory, cups]) page.hidden = page !== active;
    if (active === directory) renderTeams();
    for (const link of links) {
      if (link.hash.slice(1) + "-view" === active.id) {
        document.title = active === exhibition ? title : link.textContent + " · " + title;
        link.setAttribute("aria-current", "page");
        link.focus({ preventScroll: true });
      } else {
        link.removeAttribute("aria-current");
      }
    }
    window.scrollTo(0, 0);
  }

  function setCatalogue(entries, showSaved = false, focusId) {
    catalogue = entries;
    if (!directory.hidden && showSaved) {
      kind.value = "mine";
      search.value = "";
    }
    if (!directory.hidden) {
      renderTeams();
      if (focusId) {
        const card = get("directory").querySelector('[data-id="' + focusId + '"] button');
        (card || get("new-team")).focus();
      }
    }
    showPage();
  }

  function setBusy(busy) {
    get("new-team").disabled = busy;
    get("directory").inert = busy;
  }

  get("new-team").addEventListener("click", () => editTeam(null));
  search.addEventListener("input", renderTeams);
  kind.addEventListener("change", renderTeams);
  window.addEventListener("hashchange", showPage);
  return { setCatalogue, setBusy };
}
