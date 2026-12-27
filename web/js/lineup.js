"use strict";

function createLineupEditor(send) {
  const get = id => document.getElementById(id);
  const dialog = get("lineup-editor");
  const form = get("lineup-form");
  const list = get("editor-players");
  const error = get("editor-error");
  let teams, catalogue, team, id, trigger;
  let busy = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
    for (const button of get("match").querySelectorAll(".team .edit-lineup")) {
      const current = teams[button.dataset.side === "home" ? 0 : 1];
      button.setAttribute("aria-label", "Edit lineup for " + current.name);
    }
    if (dialog.open) {
      dialog.close();
      const target = trigger.isConnected ? trigger
        : get("rosters").querySelector(".edit-lineup[data-side=" + trigger.dataset.side + "]");
      target.focus({ preventScroll: true });
    }
  }

  function setBusy(value) {
    busy = value;
    for (const button of get("match").querySelectorAll(".edit-lineup")) button.disabled = busy;
    for (const control of form.elements) control.disabled = busy;
  }

  function playerRow(player, index) {
    const row = document.createElement("div");
    row.className = "editor-player";
    const role = document.createElement("label");
    const slot = team.players.slice(0, index + 1).filter(p => p.role === player.role).length;
    role.textContent = player.role + (team.players.filter(p => p.role === player.role).length > 1 ? " " + slot : "");
    const name = document.createElement("input");
    name.type = "text";
    name.id = "player-name-" + index;
    name.maxLength = 60;
    name.placeholder = "Optional name";
    name.value = player.name.toLowerCase() === role.textContent.toLowerCase() ? "" : player.name;
    role.htmlFor = name.id;
    name.setAttribute("aria-label", role.textContent + " name");
    const skill = document.createElement("input");
    skill.type = "range";
    skill.min = 1;
    skill.max = 10;
    skill.value = player.skill;
    skill.setAttribute("aria-label", role.textContent + " skill");
    const rating = document.createElement("strong");
    row.append(role, name, skill, rating);
    return row;
  }

  function updateSkills() {
    let total = 0;
    for (const row of list.children) {
      const skill = row.querySelector("[type=range]").valueAsNumber;
      row.querySelector("strong").textContent = skill;
      total += skill;
    }
    get("draft-average").textContent = (total / team.players.length).toFixed(1);
  }

  function resetDraft() {
    error.hidden = true;
    list.replaceChildren(...team.players.map(playerRow));
    list.scrollTop = 0;
    updateSkills();
  }

  function applySkills(skills) {
    error.hidden = true;
    list.querySelectorAll("[type=range]").forEach((input, i) => { input.value = skills[i]; });
    updateSkills();
    get("random-skills").focus({ preventScroll: true });
  }

  get("match").addEventListener("click", event => {
    const button = event.target.closest(".edit-lineup");
    if (!button || busy || !get("playback").hidden) return;
    trigger = button;
    team = teams[button.dataset.side === "home" ? 0 : 1];
    const identity = teamIdentity(team, catalogue);
    id = identity.id;
    showBadge(get("editor-badge"), identity);
    get("editor-title").textContent = team.name;
    get("editor-note").textContent = get("replay").hidden
      ? "Leave a name blank to use the role."
      : "Saving changes clears the match report and replay.";
    resetDraft();
    dialog.showModal();
  });
  list.addEventListener("input", event => {
    if (event.target.type === "range") updateSkills();
  });
  get("random-skills").addEventListener("click", () => send({ type: "draft", id }));
  get("role-names").addEventListener("click", () => {
    for (const input of list.querySelectorAll("[type=text]")) input.value = "";
  });
  get("reset-lineup").addEventListener("click", resetDraft);
  get("cancel-lineup").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (busy) return;
    const players = Array.from(list.children, (row, index) => {
      const player = team.players[index];
      const label = row.querySelector("label").textContent;
      // Preserve the casing in the original rosters on an unchanged save.
      const fallback = player.name.toLowerCase() === label.toLowerCase() ? player.name : label;
      return {
        role: player.role,
        name: row.querySelector("[type=text]").value.trim() || fallback,
        skill: row.querySelector("[type=range]").valueAsNumber,
      };
    });
    if (players.every((p, i) => p.name === team.players[i].name && p.skill === team.players[i].skill)) {
      dialog.close();
      return;
    }
    send({ type: "save-lineup", lineup: { id, players } });
  });
  return { setTeams, setBusy, applySkills, showError: () => { error.hidden = false; } };
}
