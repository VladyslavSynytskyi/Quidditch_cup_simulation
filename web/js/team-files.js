"use strict";

// Uploaded artwork is always converted to a square PNG.
async function badgeImage(file) {
  if (file.size > 5 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Unsupported badge");
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const size = Math.min(image.width, image.height);
    canvas.getContext("2d").drawImage(image, (image.width - size) / 2, (image.height - size) / 2,
      size, size, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    image.close();
  }
}

async function embeddedBadge(value) {
  if (typeof value !== "string" || value.length > 300000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value)) {
    throw new Error("Invalid embedded badge");
  }
  const bytes = Uint8Array.from(atob(value.split(",")[1]), c => c.charCodeAt(0));
  const header = new DataView(bytes.buffer);
  if (bytes.length < 24 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(16) > 4096 || header.getUint32(20) > 4096) {
    throw new Error("Invalid PNG dimensions or signature");
  }
  return badgeImage(new Blob([bytes], { type: "image/png" }));
}

function teamFile(teams) {
  // ASCII escapes also work with the CLI's platform-default file encoding.
  const text = JSON.stringify(teams, null, 2).replace(/[^\x00-\x7f]/g,
    c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return new Blob([text], { type: "application/json" });
}

function jsonFilename(value) {
  const stem = value.trim().replace(/\.json$/i, "").trim();
  return !stem || /^\.+$/.test(stem) || /[<>:"/\\|?*\x00-\x1f]/.test(stem) ? null : stem + ".json";
}

async function saveJson(blob, name, description, usePicker) {
  let handle;
  try {
    if (usePicker) {
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description, accept: { "application/json": [".json"] } }],
      });
      const stream = await handle.createWritable();
      await stream.write(blob);
      await stream.close();
    } else {
      downloadJson(blob, name);
    }
    return "saved";
  } catch (reason) {
    if (usePicker && !handle && reason.name === "AbortError") return "cancelled";
    if (usePicker && !handle && reason.name === "SecurityError") return "blocked";
    return "failed";
  }
}

function downloadJson(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function createTeamFiles(send) {
  // Allow a full catalogue of 192px badges and keep exports re-importable.
  const maxFileSize = 64 * 1024 * 1024;
  const get = id => document.getElementById(id);
  const dialog = get("team-files");
  const file = get("team-file");
  const filename = get("export-name");
  const list = get("file-teams");
  const toggle = get("toggle-file-teams");
  const action = get("confirm-file");
  const error = get("file-error");
  let teams, catalogue, importing, draft, usePicker;
  const conflict = get("file-conflict");
  let collectionOnly, pendingImport;
  let selected = [];
  let playing = false;
  let busy = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
  }

  function setBusy(value, locked = playing) {
    playing = locked;
    busy = value;
    get("import-teams").disabled = value || playing;
    get("export-teams").disabled = value || playing || teams?.every(t => teamEntry(t, catalogue).locked);
    get("import-collection").disabled = value;
    get("export-collection").disabled = value || !catalogue?.some(e => e.players && !e.locked);
    conflict.disabled = toggle.disabled = value;
    file.disabled = get("cancel-file").disabled = get("file-side").disabled = value;
    filename.disabled = value;
    for (const check of list.querySelectorAll("input")) check.disabled = value;
    updateAction();
  }

  function updateAction() {
    action.disabled = busy || !selected.length || selected.some(team => team.existing?.locked);
  }

  function showError(text = "Check that team names are distinct and each team has seven players in the correct roles with skills from 1 to 10.") {
    error.textContent = text;
    error.hidden = false;
  }

  function updateSelection() {
    // Read in file order, regardless of the order in which the boxes were checked.
    selected = Array.from(list.querySelectorAll("input:checked"), check => draft[check.value]);
    updateAction();
    error.hidden = true;
    toggle.hidden = !importing || draft.length < 2;
    toggle.textContent = selected.length === draft.length ? "Clear all" : "Select all";
    const single = importing && !collectionOnly && selected.length === 1;
    get("file-side-label").hidden = !single;
    if (single) get("file-side").value = selected[0].existing?.id === teams[1].catalogueId ? "away" : "home";
    const conflicts = selected.filter(team => team.existing?.players);
    get("file-conflict-label").hidden = !importing || !collectionOnly || !conflicts.length;
    if (!conflicts.length) conflict.value = "keep";
    const summary = get("file-summary");
    const note = get("file-note");
    summary.textContent = note.textContent = "";
    if (!importing) {
      summary.textContent = "Select teams to save with their players, skills and custom badges.";
      if (playing) summary.textContent += " Teams in play are excluded until full time.";
      if (catalogue.some(e => e.cupLocked)) summary.textContent += " Locked teams are excluded until their cup ends.";
      if (!usePicker) note.textContent = "Your browser’s download settings determine where the file is saved.";
    } else if (draft.length) {
      summary.textContent = selected.length + " of " + draft.length + " selected";
      if (!selected.length) {
        note.textContent = "Select at least one team to import.";
        return;
      }
      const active = selected.some(team => teams.some(t => t.catalogueId === team.existing?.id));
      const extra = !collectionOnly && selected.length > 2 ? "The first two selected teams will play. " : "";
      note.textContent = extra + (collectionOnly ? "Import adds the selected teams to My Teams." : "Import saves the selected teams to My Teams and replaces matching lineups.");
      if (conflicts.length) {
        const names = conflicts.slice(0, 3).map(t => t.name).join(", ");
        const more = conflicts.length > 3 ? " and " + (conflicts.length - 3) + " more" : "";
        note.textContent += " Already saved — " + names + more + ".";
      }
      if (active) note.textContent += " Replacing a participant also updates Exhibition.";
      const linked = conflicts.filter(team => team.existing.cupLinked);
      for (const name of new Set(linked.map(team => cupName(team.existing)))) {
        note.textContent += " Replacing a linked team also updates the " + name + ".";
      }
      if ((!collectionOnly || active) && !get("replay").hidden) note.textContent += " Changing the matchup clears the replay.";
      const locked = selected.find(team => team.existing?.cupLocked);
      if (locked) showError("Uncheck locked teams or finish the " + cupName(locked.existing) + " before importing them.");
      else if (selected.some(team => team.existing?.locked)) showError("Uncheck teams in play or finish the match before importing them.");
    }
  }

  function render() {
    list.replaceChildren();
    draft.forEach((team, index) => {
      const row = document.createElement("label");
      const badge = document.createElement("span");
      badge.className = "badge";
      const image = new Image();
      image.alt = "";
      const entry = importing ? team.existing : teamEntry(team, catalogue);
      showBadge(image, { badge: badgeFor(entry?.id, team.badge) });
      badge.append(image);
      const name = document.createElement("strong");
      name.textContent = team.name;
      if (team.existing?.locked) {
        const status = document.createElement("small");
        status.textContent = team.existing.cupLocked ? cupName(team.existing) + " · Locked" : "In play · Locked";
        name.append(status);
      }
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = index;
      check.checked = true;
      row.append(badge, name, check);
      list.append(row);
    });
    updateSelection();
  }

  list.addEventListener("change", updateSelection);
  toggle.addEventListener("click", () => {
    const selectAll = selected.length !== draft.length;
    for (const check of list.querySelectorAll("input")) check.checked = selectAll;
    updateSelection();
  });

  function open(isImport, collection = false) {
    collectionOnly = collection;
    conflict.value = "keep";
    importing = isImport;
    usePicker = typeof window.showSaveFilePicker === "function";
    get("files-title").textContent = importing ? "Import teams" : "Export teams";
    get("import-source").hidden = !importing;
    get("export-name-label").hidden = importing;
    filename.value = "quidditch-teams.json";
    action.textContent = importing ? "Import" : usePicker ? "Save as…" : "Download JSON";
    file.value = "";
    const source = collectionOnly ? catalogue.filter(e => e.players && !e.locked)
      : teams.filter(t => !teamEntry(t, catalogue).locked);
    draft = importing ? [] : source.map(team => ({
      name: team.name, players: team.players, badge: teamEntry(team, catalogue).badge,
    }));
    render();
    dialog.showModal();
  }

  file.addEventListener("change", async () => {
    const source = file.files[0];
    draft = [];
    render();
    if (!source) return;
    if (source.size > maxFileSize) return showError("Choose a JSON file up to 64 MB.");
    setBusy(true);
    let problem = "Choose a JSON list of teams with names and players.";
    try {
      const data = JSON.parse(await source.text());
      if (!Array.isArray(data) || !data.length) throw new Error();
      const names = new Set();
      const pending = [];
      for (const team of data) {
        problem = "Each team needs a unique name of up to 60 characters and seven players.";
        const name = typeof team?.name === "string" && team.name.trim();
        if (!name || name.length > 60 || names.has(teamNameKey(name)) ||
            !Array.isArray(team.players) || team.players.length !== 7) throw new Error();
        names.add(teamNameKey(name));
        problem = "Invalid badge for " + name + ". Use a bundled badge ID or an embedded PNG from a team export.";
        // Earlier exports from cup setup could include an explicit null.
        let badge = team.badge ?? undefined;
        if (badge !== undefined && !catalogue.some(e => e.id === badge && e.kind !== "custom")) {
          badge = await embeddedBadge(badge);
        }
        const existing = catalogue.find(e => teamNameKey(e.name) === teamNameKey(name));
        pending.push({ name, players: team.players, badge, existing });
      }
      draft = pending;
      render();
    } catch {
      showError(problem);
    } finally {
      setBusy(false);
      if (dialog.open) (list.querySelector("input") || file).focus();
    }
  });

  async function saveExport() {
    const name = jsonFilename(filename.value);
    if (!name) {
      filename.focus();
      return showError("Enter a file name without a folder path or special characters.");
    }
    const blob = teamFile(selected);
    if (blob.size > maxFileSize) return showError("This file exceeds 64 MB. Select fewer teams and save them in batches.");
    error.hidden = true;
    setBusy(true);
    const result = await saveJson(blob, name, "Quidditch teams", usePicker);
    setBusy(false);
    if (result === "saved") return dialog.close();
    if (result === "blocked") {
      usePicker = false;
      action.textContent = "Download JSON";
      showError("The browser blocked Save As. You can download the file instead.");
    } else if (result === "failed") {
      showError("Could not save this file. Try another name or folder.");
    }
    if (dialog.open) action.focus();
  }

  filename.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) action.click();
  });
  action.addEventListener("click", () => {
    if (!importing) return saveExport();
    const side = get("file-side").value;
    if (!collectionOnly && selected.length === 1 && selected[0].existing?.id === teams[side === "home" ? 1 : 0].catalogueId) {
      return showError("This team is already the opponent. Choose the other side.");
    }
    error.hidden = true;
    pendingImport = collectionOnly && conflict.value === "keep" ? selected.filter(t => !t.existing?.players) : selected;
    if (!pendingImport.length) return showError("All these teams are already saved. Choose Replace existing to update them.");
    // Both cups freeze the artwork of linked teams at kickoff.
    const rosters = pendingImport.map(({ name, players, badge, existing }) =>
      ({ name, players, badge: existing && existing.kind !== "custom" ? badge : undefined }));
    send({ type: "import-teams", teams: rosters, side, collectionOnly });
  });

  function accept(entries) {
    entries.forEach((entry, i) => {
      entry.badge = pendingImport[i].badge;
      const current = catalogue.find(e => e.id === entry.id);
      if (current) Object.assign(current, entry);
      else catalogue.push(entry);
    });
    dialog.close();
  }

  get("import-collection").addEventListener("click", () => open(true, true));
  get("export-collection").addEventListener("click", () => open(false, true));
  get("import-teams").addEventListener("click", () => open(true));
  get("export-teams").addEventListener("click", () => open(false));
  get("cancel-file").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    draft = [];
    selected = [];
    pendingImport = null;
    file.value = "";
    list.replaceChildren();
  });
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  return { setTeams, setBusy, accept, showError };
}
