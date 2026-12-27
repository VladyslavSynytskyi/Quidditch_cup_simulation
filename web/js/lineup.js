"use strict";

function createLineupEditor(send) {
  const get = id => document.getElementById(id);
  const dialog = get("lineup-editor");
  const form = get("lineup-form");
  const list = get("editor-players");
  const error = get("editor-error");
  const rosters = get("rosters");
  let teams, catalogue, team, entry, side, badge;
  const newName = get("new-team-name");
  let busy = false;
  let playing = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
    if (dialog.open) {
      dialog.close();
      if (side) rosters.querySelector(".edit-lineup[data-side=" + side + "]").focus({ preventScroll: true });
    }
  }

  function setBusy(value, locked = playing) {
    playing = locked;
    busy = value;
    for (const button of rosters.querySelectorAll(".edit-lineup")) button.disabled = busy || playing;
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
    previewBadge(entry.badge);
    list.replaceChildren(...team.players.map(playerRow));
    list.scrollTop = 0;
    updateSkills();
  }

  function previewBadge(value) {
    badge = value;
    get("badge-error").hidden = true;
    get("restore-badge").hidden = !badge;
    showBadge(get("editor-badge"), { badge: badge || badgeFor(entry.id) });
  }

  function accept(saved) {
    saved.badge = badge;
    const existing = catalogue.find(e => e.id === saved.id);
    if (existing) Object.assign(existing, saved);
    else catalogue.push(saved);
  }

  get("change-badge").addEventListener("click", () => get("badge-file").click());
  get("restore-badge").addEventListener("click", () => previewBadge(undefined));
  get("badge-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    setBusy(true);
    try {
      previewBadge(await badgeImage(file));
    } catch {
      get("badge-error").hidden = false;
    } finally {
      setBusy(false);
      get("change-badge").focus({ preventScroll: true });
    }
  });

  function applySkills(skills) {
    error.hidden = true;
    list.querySelectorAll("[type=range]").forEach((input, i) => { input.value = skills[i]; });
    updateSkills();
    get("random-skills").focus({ preventScroll: true });
  }

  rosters.addEventListener("click", event => {
    const button = event.target.closest(".edit-lineup");
    if (!button || busy || !get("playback").hidden) return;
    side = button.dataset.side;
    team = teams[side === "home" ? 0 : 1];
    entry = teamEntry(team, catalogue);
    showEditor();
  });

  function openDirectory(selected) {
    if (busy || selected?.locked) return;
    side = null;
    entry = selected || { id: null, name: "" };
    team = teams.find(t => t.catalogueId === entry.id) || (entry.players ? entry : null);
    if (team) showEditor();
    else send({ type: "new-roster" });
  }

  function startDraft(roster) {
    team = { ...roster, name: entry.name };
    showEditor();
  }

  function showEditor() {
    const active = teams.some(t => t.catalogueId === entry.id);
    const temporary = !entry.players;
    get("editor-title").textContent = team.name || "Create team";
    newName.hidden = entry.id !== null;
    newName.value = "";
    get("save-team").hidden = !temporary;
    get("save-lineup").hidden = temporary && !side;
    get("save-lineup").textContent = temporary ? "Apply to match" : "Save changes";
    let note = temporary ? "Leave a name blank to use the role." : "Changes update this team everywhere.";
    if (active) {
      note = !temporary ? "Changes update both My Teams and Exhibition."
        : side ? "Apply until you switch teams, or save this lineup to My Teams." : "Saving also updates the exhibition lineup.";
      if (!get("replay").hidden) note += " Changes clear the report and replay.";
    }
    get("editor-note").textContent = note;
    error.textContent = "Could not update the lineup. Check the names and skills and try again.";
    resetDraft();
    dialog.showModal();
    if (!newName.hidden) newName.focus();
  }
  list.addEventListener("input", event => {
    if (event.target.type === "range") updateSkills();
  });
  get("random-skills").addEventListener("click", () => send({ type: "draft", id: entry.id }));
  get("clear-names").addEventListener("click", () => {
    for (const input of list.querySelectorAll("[type=text]")) input.value = "";
  });
  get("reset-lineup").addEventListener("click", resetDraft);
  get("cancel-lineup").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (busy) return;
    const save = !side || !!entry.players || event.submitter === get("save-team");
    const name = entry.id ? entry.name : newName.value.trim();
    if (!entry.id) {
      const match = catalogue.find(e => teamNameKey(e.name) === teamNameKey(name));
      if (!name || match) {
        error.textContent = !name ? "Enter a team name." : match.locked ? "This team is playing."
          : match.players ? "This name is already in My Teams." : "Select this name from Countries or Houses to use it.";
        error.hidden = false;
        newName.focus();
        return;
      }
    }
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
    if ((!save || entry.players) && badge === entry.badge && players.every((p, i) => p.name === team.players[i].name && p.skill === team.players[i].skill)) {
      dialog.close();
      return;
    }
    send({ type: "save-lineup", lineup: { id: entry.id, name, players, save } });
  });
  return { setTeams, setBusy, applySkills, openDirectory, startDraft, accept, showError: () => { error.hidden = false; } };
}
