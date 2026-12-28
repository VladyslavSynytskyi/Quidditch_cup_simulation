"use strict";

function createCupFiles(request, getCup, getFixture, crest) {
  const get = id => document.getElementById(id);
  const dialog = get("cup-files");
  const source = get("cup-file");
  const filename = get("cup-filename");
  const summary = get("cup-file-summary");
  const houses = get("cup-file-houses");
  const note = get("cup-file-note");
  const warning = get("cup-file-warning");
  const consent = get("confirm-cup-replace");
  const error = get("cup-file-error");
  const cancel = get("cancel-cup-file");
  const action = get("confirm-cup-file");
  const sizeLimit = 64 * 1024 * 1024;
  let importing, busy, usePicker, snapshot, blob, preview;

  function setBusy(value) {
    busy = value;
    source.disabled = filename.disabled = cancel.disabled = consent.disabled = value;
    houses.inert = value;
    action.disabled = value || (importing ? !preview || (!warning.hidden && !consent.checked) : !blob);
  }

  function showError(text) {
    error.textContent = text;
    error.hidden = false;
    setBusy(false);
    error.scrollIntoView({ block: "nearest" });
  }

  function reset() {
    snapshot = blob = preview = null;
    source.value = "";
    summary.replaceChildren();
    houses.replaceChildren();
    note.textContent = "";
    error.hidden = warning.hidden = true;
    consent.checked = false;
    setBusy(false);
  }

  function describe(cup) {
    const count = cup.schedule.filter(game => game.score).length;
    const next = cup.nextFixture;
    summary.replaceChildren(element("strong", "", "House Cup · " + count + " of " + cup.schedule.length + " played"),
      element("span", "", next ? "Up next · " + next.team1 + " vs " + next.team2 : "Champion · " + cup.champion));
  }

  function open(isImport) {
    importing = isImport;
    reset();
    usePicker = typeof window.showSaveFilePicker === "function";
    get("cup-files-title").textContent = importing ? "Import tournament" : "Export tournament";
    get("cup-import-source").hidden = !importing;
    get("cup-name-label").hidden = importing;
    action.textContent = importing ? "Import tournament" : usePicker ? "Save as…" : "Download JSON";
    if (!importing) {
      describe(getCup());
      filename.value = "house-cup.json";
      note.textContent = "Includes all four lineups, badges, standings and match replays.";
      if (!usePicker) note.textContent += " Your browser’s download settings determine where the file is saved.";
      setBusy(true);
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    // Prepare the file now so Save As runs directly inside the next user click.
    if (!importing) request("export");
  }

  function links() {
    return Object.fromEntries([...houses.querySelectorAll("input:checked")].map(check =>
      [check.value, preview.linkOptions[check.value]]));
  }

  function reviewChanges() {
    const choices = links();
    const changes = [];
    if (getCup()) changes.push("Replace the open cup and its replays.");
    const replace = preview.lineups.filter(slot => choices[slot.id] === "replace");
    if (replace.length) changes.push("Replace " + replace.map(slot => slot.name).join(", ") + " in My Teams.");
    if (getFixture().some(team => ["replace", "save"].includes(choices[team.catalogueId]))) {
      changes.push("Update the Exhibition lineup and clear its current report.");
    }
    get("cup-file-changes").textContent = changes.join(" ");
    warning.hidden = !changes.length;
    consent.checked = false;
    note.textContent = Object.keys(choices).length
      ? "Checked houses will be locked in My Teams and Exhibition until the cup ends."
      : preview.nextFixture ? "All four lineups will stay private to this cup."
      : "Open the final standings and all six replays. My Teams stays unchanged.";
    setBusy(false);
  }

  function showPreview(data) {
    preview = data;
    describe(preview);
    const labels = {
      link: "Link matching saved lineup",
      save: "Save to My Teams",
      replace: "Replace saved lineup",
      locked: "Cup only · Saved team in play",
    };
    for (const [index, row] of preview.standings.entries()) {
      const slot = preview.lineups.find(item => item.name === row.name);
      const choice = preview.linkOptions[slot.id];
      const selectable = choice && choice !== "locked";
      const card = element(selectable ? "label" : "div", "cup-file-house");
      const name = element("strong", "", slot.name);
      name.append(element("small", "", labels[choice] || (preview.nextFixture ? "Cup only" : "Original lineup")));
      const points = row.points + (row.points === 1 ? " pt" : " pts");
      card.append(element("span", "", index + 1), crest(slot), name, element("span", "", points));
      if (selectable) {
        const check = document.createElement("input");
        check.type = "checkbox";
        check.value = slot.id;
        card.append(check);
      }
      houses.append(card);
    }
    action.textContent = preview.nextFixture ? "Continue cup" : "Open results";
    reviewChanges();
    (houses.querySelector("input") || (warning.hidden ? action : consent)).focus({ preventScroll: true });
    dialog.scrollTop = Math.min(summary.offsetTop, dialog.scrollHeight - dialog.clientHeight);
  }

  source.addEventListener("change", async () => {
    const file = source.files[0];
    snapshot = preview = null;
    error.hidden = warning.hidden = true;
    note.textContent = "";
    summary.replaceChildren();
    houses.replaceChildren();
    action.textContent = "Import tournament";
    setBusy(false);
    if (!file) return;
    if (file.size > sizeLimit) return fail("Choose a tournament file up to 64 MB.");
    setBusy(true);
    summary.textContent = "Checking tournament…";
    let problem = "Choose a valid House Cup JSON file.";
    try {
      const data = JSON.parse(await file.text());
      if (data?.type !== "quidditch-tournament" || !Array.isArray(data.lineups) || data.lineups.length !== 4) {
        throw new Error();
      }
      // Check browser decoding without re-encoding the saved PNG or changing link comparisons.
      problem = "A house badge could not be decoded. Choose a file with valid PNG badges.";
      for (const slot of data.lineups) {
        if (typeof slot?.badge === "string" && slot.badge.startsWith("data:")) await embeddedBadge(slot.badge);
      }
      snapshot = data;
    } catch {
      return fail(problem);
    }
    request("preview", { snapshot });
  });

  action.onclick = async () => {
    error.hidden = true;
    if (importing) {
      setBusy(true);
      return request("restore", { snapshot, links: links(), confirmed: consent.checked });
    }
    const name = jsonFilename(filename.value);
    if (!name) {
      filename.focus();
      return showError("Enter a file name without a folder path or special characters.");
    }
    setBusy(true);
    const result = await saveJson(blob, name, "Quidditch tournament", usePicker);
    setBusy(false);
    if (result === "saved") return dialog.close();
    if (result === "blocked") {
      usePicker = false;
      action.textContent = "Download JSON";
      showError("The browser blocked Save As. You can download the file instead.");
    } else if (result === "failed") {
      showError("Could not save this file. Try another name or folder.");
    }
    action.focus();
  };

  function accept(data) {
    if (data.fileError) return fail(data.fileError);
    if (data.action === "restore") return dialog.close();
    if (data.action === "preview") return showPreview(data.preview);
    blob = new Blob([JSON.stringify(data.snapshot)], { type: "application/json" });
    if (blob.size > sizeLimit) return fail("This cup exceeds the 64 MB file limit.");
    setBusy(false);
    filename.focus();
    filename.select();
  }

  function fail(text = "Could not read the tournament. Please try again.") {
    reset();
    if (importing) {
      action.textContent = "Import tournament";
      source.focus();
    }
    showError(text);
  }

  houses.onchange = reviewChanges;
  consent.onchange = () => setBusy(false);
  filename.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) action.click();
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => { if (!dialog.open) reset(); };
  get("import-cup").onclick = () => open(true);
  get("export-cup").onclick = () => open(false);
  return { accept, fail };
}
