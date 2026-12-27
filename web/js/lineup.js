"use strict";

function createLineupEditor(send) {
  const get = id => document.getElementById(id);
  const dialog = get("lineup-editor");
  const form = get("lineup-form");
  const list = get("editor-players");
  const error = get("editor-error");
  let teams, catalogue, team, id, side;
  let busy = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
    if (dialog.open) {
      dialog.close();
      get("rosters").querySelector(".edit-lineup[data-side=" + side + "]").focus({ preventScroll: true });
    }
  }

  function setBusy(value) {
    busy = value;
    for (const button of get("rosters").querySelectorAll(".edit-lineup")) button.disabled = busy;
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
    name.required = true;
    name.value = player.name;
    role.htmlFor = name.id;
    name.setAttribute("aria-label", role.textContent + " name");
    name.addEventListener("input", () => name.setCustomValidity(name.value.trim() ? "" : "Enter a player name."));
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

  function applyDraft(players, skillsOnly = false) {
    error.hidden = true;
    if (skillsOnly) {
      list.querySelectorAll("[type=range]").forEach((input, i) => { input.value = players[i].skill; });
    } else {
      list.replaceChildren(...players.map(playerRow));
      list.scrollTop = 0;
    }
    updateSkills();
  }

  get("rosters").addEventListener("click", event => {
    const button = event.target.closest(".edit-lineup");
    if (!button || busy || !get("playback").hidden) return;
    side = button.dataset.side;
    team = teams[side === "home" ? 0 : 1];
    const identity = teamIdentity(team, catalogue);
    id = identity.id;
    showBadge(get("editor-badge"), identity);
    get("editor-title").textContent = team.name;
    get("editor-note").textContent = get("replay").hidden
      ? "Skill 1–10 · Changes last until you reload."
      : "Saving changes clears the match report and replay.";
    applyDraft(team.players);
    dialog.showModal();
  });
  list.addEventListener("input", event => {
    if (event.target.type === "range") updateSkills();
  });
  get("random-lineup").addEventListener("click", () => send({ type: "draft", id, skillsOnly: false }));
  get("random-skills").addEventListener("click", () => send({ type: "draft", id, skillsOnly: true }));
  get("reset-lineup").addEventListener("click", () => applyDraft(team.players));
  get("cancel-lineup").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (busy) return;
    const players = Array.from(list.children, (row, index) => ({
      role: team.players[index].role,
      name: row.querySelector("[type=text]").value.trim(),
      skill: row.querySelector("[type=range]").valueAsNumber,
    }));
    if (players.every((p, i) => p.name === team.players[i].name && p.skill === team.players[i].skill)) {
      dialog.close();
      return;
    }
    send({ type: "save-lineup", lineup: { id, players } });
  });
  return { setTeams, setBusy, applyDraft, showError: () => { error.hidden = false; } };
}
