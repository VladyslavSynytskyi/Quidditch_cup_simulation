"use strict";

function createNavigation(pauseMatch) {
  const get = id => document.getElementById(id);
  const links = get("main-nav").querySelectorAll("a");
  const directory = get("teams-view");
  const exhibition = get("exhibition-view");
  const search = get("directory-search");
  const kind = get("directory-kind");
  const title = document.title;
  let catalogue;

  function renderTeams() {
    const { matches } = searchTeams(catalogue, kind.value, search.value);
    const cards = matches.map(entry => {
      const row = document.createElement("li");
      row.className = "card";
      row.dataset.id = entry.id;
      appendTeamLabel(row, entry);
      return row;
    });
    get("directory").replaceChildren(...cards);
    get("directory-empty").hidden = matches.length > 0;
    get("directory-count").textContent = matches.length + (matches.length === 1 ? " team" : " teams");
  }

  function showPage() {
    if (!catalogue) return; // Startup will read the latest URL when the worker is ready.
    const teams = location.hash === "#teams";
    if (teams) pauseMatch();
    const modal = document.querySelector("dialog[open]");
    if (modal) {
      // Back and Forward should never discard an open draft.
      modal.addEventListener("close", showPage, { once: true });
      return;
    }
    if (teams === exhibition.hidden) return;
    exhibition.hidden = teams;
    directory.hidden = !teams;
    if (teams) renderTeams();
    document.title = teams ? "Teams · " + title : title;
    for (const link of links) {
      if (link.hash === (teams ? "#teams" : "#exhibition")) {
        link.setAttribute("aria-current", "page");
        link.focus({ preventScroll: true });
      } else {
        link.removeAttribute("aria-current");
      }
    }
    window.scrollTo(0, 0);
  }

  function setCatalogue(entries) {
    catalogue = entries;
    const custom = kind.querySelector('[value="custom"]');
    custom.hidden = !entries.some(entry => entry.kind === "custom");
    if (custom.hidden && kind.value === "custom") kind.value = "all";
    if (!directory.hidden) renderTeams();
    showPage();
  }

  search.addEventListener("input", renderTeams);
  kind.addEventListener("change", renderTeams);
  window.addEventListener("hashchange", showPage);
  return { setCatalogue };
}
