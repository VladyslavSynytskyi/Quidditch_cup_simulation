"use strict";

// Only a locally decoded, square PNG ever reaches the catalogue or an export.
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

function downloadTeams(teams) {
  // ASCII escapes also work with the CLI's platform-default file encoding.
  const text = JSON.stringify(teams, null, 2).replace(/[^\x00-\x7f]/g,
    c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = "quidditch-teams.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function createTeamFiles(send) {
  const get = id => document.getElementById(id);
  const dialog = get("team-files");
  const file = get("team-file");
  const list = get("file-teams");
  const action = get("confirm-file");
  const error = get("file-error");
  let teams, catalogue, importing, draft;
  let busy = false;

  function setTeams(next, entries) {
    teams = next;
    catalogue = entries;
  }

  function setBusy(value) {
    busy = value;
    get("import-teams").disabled = get("export-teams").disabled = value;
    file.disabled = get("cancel-file").disabled = get("file-side").disabled = value;
    action.disabled = value || !draft?.length;
  }

  function showError(text = "Check that team names are distinct and each team has seven players in the correct roles with skills from 1 to 10.") {
    error.textContent = text;
    error.hidden = false;
  }

  function render() {
    list.replaceChildren();
    error.hidden = true;
    get("file-side-label").hidden = !importing || draft.length !== 1;
    const summary = get("file-summary");
    const note = get("file-note");
    summary.textContent = note.textContent = "";
    if (!importing) {
      summary.textContent = "Select teams to download with their players, skills and custom badges.";
    } else if (draft.length) {
      summary.textContent = draft.length === 1 ? "One team found" : draft.length + " teams found";
      const extra = draft.length > 2 ? "The first two teams will play. Find the rest under Change team. " : "";
      const replay = get("replay").hidden ? "." : " and clears the last match.";
      note.textContent = extra + "Import replaces matching lineups and badges" + replay;
    }
    draft.forEach(team => {
      const row = document.createElement(importing ? "div" : "label");
      const badge = document.createElement("span");
      badge.className = "badge";
      const image = new Image();
      image.alt = "";
      const entry = catalogue.find(e => e.name.toLowerCase() === team.name.toLowerCase());
      showBadge(image, { badge: team.badge || badgeFor(entry?.id) });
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
    action.disabled = !draft.length;
  }

  function open(isImport) {
    importing = isImport;
    get("files-title").textContent = importing ? "Import teams" : "Export teams";
    get("import-source").hidden = !importing;
    action.textContent = importing ? "Import" : "Download JSON";
    file.value = "";
    draft = importing ? [] : teams.map(team => ({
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
    if (source.size > 10 * 1024 * 1024) return showError("Choose a JSON file up to 10 MB.");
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
        if (!name || name.length > 60 || names.has(name.toLowerCase()) ||
            !Array.isArray(team.players) || team.players.length !== 7) throw new Error();
        names.add(name.toLowerCase());
        problem = "Invalid badge for " + name + ". Use an embedded PNG from a team export.";
        const badge = team.badge === undefined ? undefined : await embeddedBadge(team.badge);
        pending.push({ name, players: team.players, badge });
      }
      draft = pending;
      const sameSide = teams.findIndex(team => team.name.toLowerCase() === draft[0].name.toLowerCase());
      get("file-side").value = sameSide === 1 ? "away" : "home";
      render();
    } catch {
      showError(problem);
    } finally {
      setBusy(false);
    }
  });

  action.addEventListener("click", () => {
    if (!importing) {
      downloadTeams(draft.filter((_, i) => list.children[i].querySelector("input").checked));
      dialog.close();
      return;
    }
    const side = get("file-side").value;
    if (draft.length === 1 && draft[0].name.toLowerCase() === teams[side === "home" ? 1 : 0].name.toLowerCase()) {
      return showError("This team is already the opponent. Choose the other side.");
    }
    error.hidden = true;
    send({ type: "import-teams", teams: draft.map(({ name, players }) => ({ name, players })), side });
  });

  function accept(entries) {
    entries.forEach((entry, i) => {
      entry.badge = draft[i].badge;
      const current = catalogue.find(e => e.id === entry.id);
      if (current) current.badge = entry.badge;
      else catalogue.push(entry);
    });
    dialog.close();
  }

  get("import-teams").addEventListener("click", () => open(true));
  get("export-teams").addEventListener("click", () => open(false));
  get("cancel-file").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  return { setTeams, setBusy, accept, showError };
}
