"use strict";

function createLineupEditor(send) {
  const get = id => document.getElementById(id);
  const dialog = get("lineup-editor");
  const form = get("lineup-form");
  const list = get("editor-players");
  const rating = get("draft-rating");
  rating.parentElement.title = teamRatingHint;
  const error = get("editor-error");
  const rosters = get("rosters");
  let teams, catalogue, team, entry, side, badge;
  const newName = get("new-team-name");
  const note = get("editor-note");
  const replace = get("replace-team");
  const remove = get("remove-dialog");
  const replacement = get("replacement-team");
  const badgePicker = createBadgePicker(chooseBadge);
  let matched, manualBadge, replacing;
  let draftOpener;
  let cup;
  let busy = false;
  let playing = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
    updateEditButtons();
    if (dialog.open) {
      dialog.close();
      if (side) rosters.querySelector(".edit-lineup[data-side=" + side + "]").focus({ preventScroll: true });
    }
  }

  function updateEditButtons() {
    for (const button of rosters.querySelectorAll(".edit-lineup")) {
      const team = teams?.[button.dataset.side === "home" ? 0 : 1];
      const current = team && teamEntry(team, catalogue);
      const locked = current?.cupLocked;
      button.disabled = !!locked || busy || playing;
      button.textContent = locked ? "Cup locked" : "Edit lineup";
      if (team) button.setAttribute("aria-label", (locked ? cupName(current) + " locks " : "Edit lineup for ") + team.name);
    }
  }

  function setBusy(value, locked = playing) {
    playing = locked;
    busy = value;
    updateEditButtons();
    for (const control of form.elements) control.disabled = busy;
    get("save-team").disabled = busy || !!matched?.locked || !!cup?.entry.locked;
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
    const players = team.players.map(({ role }, index) => {
      const row = list.children[index];
      const skill = row.querySelector("[type=range]").valueAsNumber;
      row.querySelector("strong").textContent = skill;
      return { role, skill };
    });
    rating.textContent = teamRating(players);
  }

  function resetDraft() {
    error.hidden = true;
    manualBadge = false;
    if (entry.players) {
      newName.value = entry.name;
      newName.hidden = true;
      get("rename-team").hidden = false;
      get("editor-title").textContent = entry.name;
      updateRename();
    } else if (entry.id) {
      previewBadge(entry.badge);
    } else {
      updateName();
    }
    list.replaceChildren(...team.players.map(playerRow));
    list.scrollTop = 0;
    updateSkills();
  }

  function defaultBadgeId() {
    return newName.hidden ? entry.id : matched?.id;
  }

  function previewBadge(value) {
    badge = value;
    get("badge-error").hidden = true;
    showBadge(get("editor-badge"), { badge: badgeFor(defaultBadgeId(), badge) });
  }

  function chooseBadge(value) {
    manualBadge = true;
    previewBadge(value);
  }

  function isSelected(id) {
    return teams.some(t => t.catalogueId === id);
  }

  function category() {
    return entry.kind === "country" ? "Countries" : "Houses";
  }

  function updateRename() {
    const key = teamNameKey(newName.value);
    matched = catalogue.find(e => teamNameKey(e.name) === key);
    const conflict = matched && matched.id !== entry.id && (matched.players || isSelected(matched.id));
    const active = isSelected(entry.id);
    error.hidden = true;
    note.classList.toggle("warning", !key || !!conflict);
    if (!key || conflict) {
      note.textContent = !key ? "Enter a team name." : matched.name + " already has a lineup. Choose another name.";
      return false;
    }
    const released = entry.kind !== "custom" && matched?.id !== entry.id;
    note.textContent = released ? entry.name + " will return to " + category() + ". " : "";
    note.textContent += active ? "Changes update both My Teams and Exhibition." : "Changes update this team everywhere.";
    if (isCupLinked(entry)) note.textContent += released ? " Choose a replacement in Cups." : " This also updates the " + cupName(entry) + ".";
    if (active && !get("replay").hidden) note.textContent += " Changes clear the report and replay.";
    // Keep an original flag or house emblem when its team becomes a custom club.
    const retained = entry.badge || (released && !matched ? entry.id : undefined);
    previewBadge(manualBadge ? badge : retained);
    return true;
  }

  function updateName() {
    const key = teamNameKey(newName.value);
    matched = catalogue.find(e => teamNameKey(e.name) === key);
    const active = !!matched && isSelected(matched.id);
    const existing = !!matched?.players || active;
    error.hidden = true;
    if (matched?.cupLocked) {
      note.textContent = matched.name + " is locked until the " + cupName(matched) + " ends.";
    } else if (matched?.locked) {
      note.textContent = matched.name + " is playing. Finish the match before replacing this team.";
    } else if (existing) {
      const where = matched.players ? (active ? "My Teams and Exhibition" : "My Teams") : "Exhibition";
      note.textContent = "Saving will replace " + matched.name + " in " + where + ".";
      if (isCupLinked(matched)) note.textContent += " This also updates the " + cupName(matched) + ".";
      if (active && !get("replay").hidden) note.textContent += " This clears the report and replay.";
    } else {
      note.textContent = "Leave a player name blank to use the role.";
    }
    note.classList.toggle("warning", existing);
    get("save-team").disabled = busy || !!matched?.locked;
    get("save-team").textContent = existing && !matched.locked ? "Review replacement" : "Save to My Teams";
    previewBadge(manualBadge ? badge : matched?.badge);
    return existing;
  }

  function accept(saved, releasedId) {
    if (releasedId) {
      const index = catalogue.findIndex(e => e.id === releasedId);
      const previous = catalogue[index];
      if (previous.kind === "custom") catalogue.splice(index, 1);
      else {
        delete previous.players;
        delete previous.badge;
      }
    }
    if (!saved) return;
    // The cup worker uses null for default artwork. Team files omit that field.
    saved.badge = badge ?? undefined;
    mergeCatalogueEntry(catalogue, saved);
  }

  get("rename-team").addEventListener("click", () => {
    get("rename-team").hidden = true;
    get("editor-title").textContent = "Rename team";
    newName.hidden = false;
    newName.focus();
    newName.select();
  });
  newName.addEventListener("input", () => entry.players ? updateRename() : updateName());
  get("change-badge").addEventListener("click", () => badgePicker.open(catalogue, defaultBadgeId(), badge));
  get("badge-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    setBusy(true);
    try {
      chooseBadge(await badgeImage(file));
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
    if (!button || button.disabled || busy || !get("playback").hidden) return;
    cup = null;
    side = button.dataset.side;
    team = teams[side === "home" ? 0 : 1];
    entry = teamEntry(team, catalogue);
    showEditor();
  });

  function openDirectory(selected) {
    if (busy || selected?.locked) return;
    cup = null;
    side = null;
    entry = selected || { id: null, name: "" };
    team = teams.find(t => t.catalogueId === entry.id) || (entry.players ? entry : null);
    if (team) showEditor();
    else {
      // Creating a draft temporarily disables the button that opened the editor.
      draftOpener = document.activeElement;
      send({ type: "new-roster" });
    }
  }

  function openCup(slot, mode, apply) {
    const saved = catalogue.find(e => e.id === slot.id);
    const linked = slot.source === "linked";
    if (busy || (linked && saved.locked)) return;
    cup = { entry: saved, linked, apply };
    side = null;
    team = slot;
    // Cup participants and positions are fixed. Players and artwork are editable.
    entry = { id: slot.id, name: slot.name, badge: slot.badge };
    showEditor();
    get("save-lineup").hidden = false;
    get("save-lineup").textContent = linked ? "Save changes" : "Apply to cup";
    get("save-team").hidden = linked || mode === "temporary";
    get("save-team").disabled = !!saved.locked;
    if (linked) {
      note.textContent = saved.houseLinked && saved.worldLinked
        ? "Changes update both cups and My Teams." : "Changes update this cup and My Teams.";
      if (isSelected(slot.id)) {
        note.textContent += " Exhibition will also update.";
        if (!get("replay").hidden) note.textContent += " This clears the report and replay.";
      }
    } else if (mode === "temporary") {
      note.textContent = "Changes stay in this cup only.";
    } else if (saved.locked) {
      note.textContent = "You can edit this cup lineup. Finish the " +
        (saved.cupLocked ? cupName(saved) : "exhibition") + " before saving to My Teams.";
    } else {
      note.textContent = "Apply only to this cup, or save to My Teams to share future changes.";
    }
  }

  function startDraft(roster) {
    team = { ...roster, name: entry.name };
    draftOpener.focus({ preventScroll: true });
    draftOpener = null;
    showEditor();
  }

  function showEditor() {
    matched = null;
    get("save-team").disabled = false;
    get("save-team").textContent = "Save to My Teams";
    note.classList.remove("warning");
    const active = isSelected(entry.id);
    const temporary = !entry.players;
    get("editor-title").textContent = team.name || "Create team";
    newName.hidden = entry.id !== null;
    newName.value = "";
    get("save-team").hidden = !temporary;
    get("rename-team").hidden = get("remove-team").hidden = temporary;
    get("save-lineup").hidden = temporary && !side;
    get("save-lineup").textContent = temporary ? "Apply to match" : "Save changes";
    note.textContent = "Leave a name blank to use the role.";
    if (active && temporary) {
      note.textContent = side ? "Apply until you switch teams, or save this lineup to My Teams." : "Saving also updates the exhibition lineup.";
      if (!get("replay").hidden) note.textContent += " Changes clear the report and replay.";
    }
    resetDraft();
    dialog.showModal();
    if (!newName.hidden) newName.focus();
  }
  list.addEventListener("input", event => {
    if (event.target.type === "range") updateSkills();
  });
  get("random-skills").addEventListener("click", () => send({ type: "draft", id: cup && !cup.linked ? null : entry.id }));
  get("clear-names").addEventListener("click", () => {
    for (const input of list.querySelectorAll("[type=text]")) input.value = "";
  });
  get("reset-lineup").addEventListener("click", resetDraft);
  get("cancel-lineup").addEventListener("click", () => dialog.close());
  get("remove-team").addEventListener("click", () => {
    if (!entry.players || entry.locked || busy) return;
    const active = isSelected(entry.id);
    const custom = entry.kind === "custom";
    let text = "Remove " + entry.name + " and its lineup from My Teams?";
    if (!custom) {
      text += " The original badge and name will return to " + category() + ".";
      if (active) text += " Exhibition will use a fresh temporary lineup.";
    }
    if (active && !get("replay").hidden) text += " This clears the report and replay.";
    if (isCupLinked(entry)) text += " You’ll need to choose a replacement in Cups.";
    get("remove-note").textContent = text;
    get("replacement-label").hidden = !active || !custom;
    get("confirm-remove").disabled = active && custom;
    replacement.replaceChildren();
    if (active && custom) {
      const choices = catalogue.filter(e => !isSelected(e.id)).sort((a, b) => a.name.localeCompare(b.name));
      replacement.add(new Option("Choose a team", ""));
      for (const e of choices) replacement.add(new Option(e.name, e.id));
    }
    remove.showModal();
  });
  replacement.addEventListener("change", () => { get("confirm-remove").disabled = !replacement.value; });
  get("cancel-remove").addEventListener("click", () => remove.close());
  get("confirm-remove").addEventListener("click", () => {
    remove.close();
    send({ type: "remove-team", id: entry.id, replacement: replacement.value });
  });
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  form.addEventListener("submit", event => {
    event.preventDefault();
    submitLineup(event.submitter);
  });
  get("cancel-replace").addEventListener("click", () => replace.close());
  get("confirm-replace").addEventListener("click", () => {
    replace.close();
    submitLineup(get("save-team"), replacing);
  });

  function reviewReplacement(id, warning) {
    replacing = id;
    get("replace-note").textContent = warning;
    replace.showModal();
  }

  function validateNewTeam(name, replaceId) {
    const existing = updateName();
    if (!name || matched?.locked) {
      if (!name) {
        error.textContent = "Enter a team name.";
        error.hidden = false;
      }
      newName.focus();
      return false;
    }
    if (existing && replaceId !== matched.id) {
      reviewReplacement(matched.id, note.textContent + " This will save the lineup and badge you just chose. You can’t undo this change.");
      return false;
    }
    return true;
  }

  function submissionName(replaceId) {
    const name = newName.hidden ? entry.name : newName.value.trim();
    if (!entry.id) return validateNewTeam(name, replaceId) ? name : null;
    if (!entry.players || newName.hidden) return name;
    if (!updateRename()) {
      newName.focus();
      return null;
    }
    return matched && matched.kind !== "custom" ? matched.name : name;
  }

  function readPlayer(row, index) {
    const player = team.players[index];
    const label = row.querySelector("label").textContent;
    // Preserve the casing in the original rosters on an unchanged save.
    const fallback = player.name.toLowerCase() === label.toLowerCase() ? player.name : label;
    return {
      role: player.role,
      name: row.querySelector("[type=text]").value.trim() || fallback,
      skill: row.querySelector("[type=range]").valueAsNumber,
    };
  }

  function matchesOriginal(name, players) {
    return name === entry.name && badge === entry.badge &&
      players.every((p, i) => p.name === team.players[i].name && p.skill === team.players[i].skill);
  }

  function cupReplacementWarning() {
    const where = cup.entry.players ? "My Teams" : "Exhibition";
    let warning = "Saving replaces the " + entry.name + " lineup and badge in " + where + ".";
    if (isCupLinked(cup.entry)) warning += " This also updates the " + cupName(cup.entry) + ".";
    if (isSelected(entry.id)) {
      if (cup.entry.players) warning += " Exhibition will also update.";
      if (!get("replay").hidden) warning += " This clears the report and replay.";
    }
    return warning + " Future changes will be shared with this cup.";
  }

  function submitCupLineup(players, share, replaceId) {
    if (share) {
      if (get("save-team").hidden || cup.entry.locked) return;
      if (replaceId !== entry.id && (cup.entry.players || isSelected(entry.id))) {
        return reviewReplacement(entry.id, cupReplacementWarning());
      }
    } else if (matchesOriginal(entry.name, players)) {
      return dialog.close();
    }
    cup.apply({ id: entry.id, players, badge, save: share, replaceId });
  }

  function submitLineup(submitter, replaceId) {
    if (busy) return;
    const name = submissionName(replaceId);
    if (name === null) return;
    const players = Array.from(list.children, readPlayer);
    const share = submitter === get("save-team");
    if (cup) return submitCupLineup(players, share, replaceId);

    const save = !side || !!entry.players || share;
    const firstSave = save && !entry.players;
    if (!firstSave && matchesOriginal(name, players)) return dialog.close();
    send({ type: "save-lineup", lineup: { id: entry.id, name, players, badge, save, replaceId } });
  }

  function showError() {
    error.textContent = "Could not update the lineup. Check the names and skills and try again.";
    error.hidden = false;
  }
  return { setTeams, setBusy, applySkills, openDirectory, openCup, startDraft, accept, showError };
}
