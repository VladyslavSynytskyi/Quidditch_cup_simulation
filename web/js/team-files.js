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

function downloadTeams(blob, name) {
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
  const action = get("confirm-file");
  const error = get("file-error");
  let teams, catalogue, importing, draft, usePicker;
  const conflict = get("file-conflict");
  let collectionOnly, pendingImport;
  let playing = false;
  let busy = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
  }

  function setBusy(value, locked = playing) {
    playing = locked;
    busy = value;
    get("import-teams").disabled = get("export-teams").disabled = value || playing;
    get("import-collection").disabled = value;
    get("export-collection").disabled = value || !catalogue?.some(e => e.players && !e.locked);
    conflict.disabled = value;
    file.disabled = get("cancel-file").disabled = get("file-side").disabled = value;
    filename.disabled = value;
    for (const check of list.querySelectorAll("input")) check.disabled = value;
    action.disabled = value || !draft?.length || draft.some(team => team.existing?.locked);
  }

  function showError(text = "Check that team names are distinct and each team has seven players in the correct roles with skills from 1 to 10.") {
    error.textContent = text;
    error.hidden = false;
  }

  function render() {
    list.replaceChildren();
    error.hidden = true;
    get("file-side-label").hidden = !importing || collectionOnly || draft.length !== 1;
    const conflicts = draft.filter(team => team.existing?.players);
    get("file-conflict-label").hidden = !importing || !collectionOnly || !conflicts.length;
    const blocked = draft.some(team => team.existing?.locked);
    const summary = get("file-summary");
    const note = get("file-note");
    summary.textContent = note.textContent = "";
    if (!importing) {
      summary.textContent = "Select teams to save with their players, skills and custom badges.";
      if (playing) summary.textContent += " Teams in play are excluded until full time.";
      if (!usePicker) note.textContent = "Your browser’s download settings determine where the file is saved.";
    } else if (draft.length) {
      summary.textContent = draft.length === 1 ? "One team found" : draft.length + " teams found";
      const active = draft.some(team => teams.some(t => t.catalogueId === team.existing?.id));
      const extra = !collectionOnly && draft.length > 2 ? "The first two teams will play. " : "";
      note.textContent = extra + (collectionOnly ? "Import adds teams to My Teams." : "Import saves all teams to My Teams and replaces matching lineups.");
      if (conflicts.length) {
        const names = conflicts.slice(0, 3).map(t => t.name).join(", ");
        const more = conflicts.length > 3 ? " and " + (conflicts.length - 3) + " more" : "";
        note.textContent += " Already saved — " + names + more + ".";
      }
      if (active) note.textContent += " Replacing a participant also updates Exhibition.";
      if ((!collectionOnly || active) && !get("replay").hidden) note.textContent += " Changing the matchup clears the replay.";
      if (blocked) showError("This file includes a team in play. Finish the match before importing it.");
    }
    draft.forEach(team => {
      const row = document.createElement(importing ? "div" : "label");
      const badge = document.createElement("span");
      badge.className = "badge";
      const image = new Image();
      image.alt = "";
      const entry = importing ? team.existing : teamEntry(team, catalogue);
      showBadge(image, { badge: badgeFor(entry?.id, team.badge) });
      badge.append(image);
      const name = document.createElement("strong");
      name.textContent = team.name;
      row.append(badge, name);
      if (!importing) {
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        check.addEventListener("change", () => { action.disabled = !list.querySelector(":checked"); });
        row.append(check);
      }
      list.append(row);
    });
    action.disabled = !draft.length || blocked;
  }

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
    const source = collectionOnly ? catalogue.filter(e => e.players && !e.locked) : teams;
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
        let badge = team.badge;
        if (badge !== undefined && !catalogue.some(e => e.id === badge && e.kind !== "custom")) {
          badge = await embeddedBadge(badge);
        }
        const existing = catalogue.find(e => teamNameKey(e.name) === teamNameKey(name));
        pending.push({ name, players: team.players, badge, existing });
      }
      draft = pending;
      const sameSide = teams.findIndex(team => team.catalogueId === draft[0].existing?.id);
      get("file-side").value = sameSide === 1 ? "away" : "home";
      render();
    } catch {
      showError(problem);
    } finally {
      setBusy(false);
    }
  });

  async function saveExport() {
    const stem = filename.value.trim().replace(/\.json$/i, "").trim();
    if (!stem || /^\.+$/.test(stem) || /[<>:"/\\|?*\x00-\x1f]/.test(stem)) {
      filename.focus();
      return showError("Enter a file name without a folder path or special characters.");
    }
    const name = stem + ".json";
    const blob = teamFile(draft.filter((_, i) => list.children[i].querySelector("input").checked));
    if (blob.size > maxFileSize) return showError("This file exceeds 64 MB. Select fewer teams and save them in batches.");
    error.hidden = true;
    if (!usePicker) {
      downloadTeams(blob, name);
      dialog.close();
      return;
    }

    setBusy(true);
    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "Quidditch teams", accept: { "application/json": [".json"] } }],
      });
      const stream = await handle.createWritable();
      await stream.write(blob);
      await stream.close();
      dialog.close();
    } catch (reason) {
      if (!handle && reason.name === "AbortError") return;
      if (!handle && reason.name === "SecurityError") {
        usePicker = false;
        action.textContent = "Download JSON";
        showError("The browser blocked Save As. You can download the file instead.");
      } else {
        showError("Could not save this file. Try another name or folder.");
      }
    } finally {
      setBusy(false);
      if (dialog.open) action.focus();
    }
  }

  filename.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) action.click();
  });
  action.addEventListener("click", () => {
    if (!importing) return saveExport();
    const side = get("file-side").value;
    if (!collectionOnly && draft.length === 1 && draft[0].existing?.id === teams[side === "home" ? 1 : 0].catalogueId) {
      return showError("This team is already the opponent. Choose the other side.");
    }
    error.hidden = true;
    pendingImport = collectionOnly && conflict.value === "keep" ? draft.filter(t => !t.existing?.players) : draft;
    if (!pendingImport.length) return showError("All these teams are already saved. Choose Replace existing to update them.");
    send({ type: "import-teams", teams: pendingImport.map(({ name, players }) => ({ name, players })), side, collectionOnly });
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
    pendingImport = null;
    file.value = "";
    list.replaceChildren();
  });
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  return { setTeams, setBusy, accept, showError };
}
