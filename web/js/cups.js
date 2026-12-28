"use strict";

function createCupSetup(send, edit) {
  const get = id => document.getElementById(id);
  const setup = get("cup-setup");
  const review = get("cup-review");
  const discard = get("discard-cup");
  const choices = new Map();
  let houses = [];
  let draft;
  let focusHouse;

  function request(action, fields = {}) {
    get("cup-error").hidden = true;
    send({ type: "cup", action, cupId: draft?.cupId, ...fields });
  }

  function houseCard(slot) {
    const card = element("article", "card house-card");
    card.dataset.id = slot.id;
    const heading = element("div", "house-heading");
    const badge = element("span", "badge");
    const image = new Image();
    image.alt = "";
    showBadge(image, { badge: badgeFor(slot.id, slot.badge) });
    badge.append(image);
    heading.append(badge, element("h3", "", slot.name));
    if (slot.players) {
      const average = slot.players.reduce((sum, p) => sum + p.skill, 0) / slot.players.length;
      heading.append(element("span", "average", "Avg. skill " + average.toFixed(1)));
    }
    card.append(heading);
    return card;
  }

  function renderChoices() {
    const mine = setup.elements.mode.value === "mine";
    const cards = houses.map(house => {
      const available = mine && house.players && !house.locked;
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
        label.append(check, "Use saved lineup");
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
        if (source === "linked" && (!house.players || house.locked)) continue;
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
      const source = button.disabled ? "In match · Locked" : linked ? "My Teams" : "Cup only";
      card.append(element("span", "house-source", source), playerList(slot));
      actions.append(button);
    }
    card.append(actions);
    return card;
  }

  function setTeams(catalogue, releasedId) {
    houses = catalogue.filter(entry => entry.kind === "house");
    if (releasedId) choices.delete(releasedId);
    for (const house of houses) house.cupLinked = false;
    if (!draft) return renderChoices();
    for (const slot of draft.lineups) {
      if (slot.source !== "linked") continue;
      const house = houses.find(h => h.id === slot.id);
      if (releasedId === slot.id || !house.players) {
        Object.assign(slot, { source: "missing", players: null, badge: null });
      } else {
        house.cupLinked = true;
        Object.assign(slot, { players: house.players, badge: house.badge });
      }
    }
    get("cup-summary").textContent = draft.mode === "temporary"
      ? "Temporary teams · All four lineups stay in this cup."
      : "Edits to saved houses also update My Teams. You can save a new house from its lineup editor.";
    get("cup-lineups").replaceChildren(...draft.lineups.map(reviewCard));
  }

  function accept(data, catalogue) {
    draft = data.action === "discard" ? null : { cupId: data.cupId, mode: data.mode, lineups: data.lineups };
    setup.hidden = !!draft;
    review.hidden = !draft;
    if (!draft) get("cup-lineups").replaceChildren();
    setTeams(catalogue);
    if (get("cups-view").hidden) return;
    if (!draft) setup.querySelector(":checked").focus();
    else if (data.action === "setup") get("cup-review-title").focus();
    else get("cup-lineups").querySelector('[data-id="' + focusHouse + '"] button')?.focus({ preventScroll: true });
  }

  for (const mode of setup.elements.mode) mode.addEventListener("change", renderChoices);
  setup.addEventListener("submit", event => {
    event.preventDefault();
    const linkedIds = Array.from(setup.querySelectorAll("input[type=checkbox]:checked"), input => input.value);
    request("setup", { mode: setup.elements.mode.value, linkedIds });
  });
  get("reset-cup").onclick = () => discard.showModal();
  discard.addEventListener("submit", event => {
    if (event.submitter.value === "discard") request("discard");
  });
  return {
    setTeams, accept,
    reset() {
      choices.clear();
      draft = null;
      setup.hidden = false;
      review.hidden = get("cup-error").hidden = true;
      get("cup-lineups").replaceChildren();
    },
    setBusy(value) { get("cups-view").inert = value; },
    showError() { get("cup-error").hidden = false; },
  };
}
