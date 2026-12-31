"use strict";

function createCupFiles(getFixture, getCatalogue) {
  const get = id => document.getElementById(id);
  const dialog = get("cup-files");
  const source = get("cup-file");
  const filename = get("cup-filename");
  const summary = get("cup-file-summary");
  const houses = get("cup-file-houses");
  const countries = get("cup-file-countries");
  const tools = get("cup-country-tools");
  const search = get("cup-country-search");
  const toggle = get("cup-country-toggle");
  const note = get("cup-file-note");
  const warning = get("cup-file-warning");
  const consent = get("confirm-cup-replace");
  const error = get("cup-file-error");
  const cancel = get("cancel-cup-file");
  const action = get("confirm-cup-file");
  const sizeLimit = 64 * 1024 * 1024;
  const localTeams = new Map();
  let importing, busy, usePicker, snapshot, blob, preview;
  let world, request, getCup;

  function connect(format, send, currentCup, unavailable) {
    if (format === "world") {
      const buttons = get("cup-tools").querySelector(".cup-file-actions").cloneNode(true);
      for (const button of buttons.children) button.id = button.id.replace("-cup", "-world");
      get("world-tools").append(buttons);
    }
    function launch(isImport) {
      world = format === "world";
      request = send;
      getCup = currentCup;
      open(isImport);
    }
    const importButton = get("import-" + format);
    const exportButton = get("export-" + format);
    importButton.onclick = () => launch(true);
    exportButton.onclick = () => launch(false);
    return function updateTools() {
      const hidden = unavailable();
      const title = format === "world" ? "Tournament size" : "Choose your teams";
      get(format + "-tools").hidden = hidden;
      get(format + "-tools-title").textContent = currentCup() ? "Cup overview" : title;
      exportButton.hidden = !currentCup();
      importButton.disabled = hidden || get("cups-view").inert;
      exportButton.disabled = exportButton.hidden || importButton.disabled;
    };
  }

  function setBusy(value) {
    busy = value;
    source.disabled = filename.disabled = cancel.disabled = consent.disabled = value;
    houses.inert = countries.inert = tools.inert = value;
    action.disabled = value || (importing ? !preview || (!warning.hidden && !consent.checked) : !blob);
  }

  function showError(text) {
    error.textContent = text;
    error.hidden = false;
    setBusy(false);
    error.scrollIntoView({ block: "nearest" });
  }

  function clearPreview() {
    snapshot = blob = preview = null;
    localTeams.clear();
    summary.replaceChildren();
    houses.replaceChildren();
    countries.replaceChildren();
    countries.hidden = tools.hidden = true;
    search.value = "";
    note.textContent = "";
    error.hidden = warning.hidden = true;
    consent.checked = false;
    setBusy(false);
  }

  function reset() {
    source.value = "";
    clearPreview();
  }

  function describe(cup) {
    const next = cup.nextFixture;
    const count = world ? cup.played : cup.schedule.filter(game => game.score).length;
    const total = world ? cup.totalFixtures : cup.schedule.length;
    const name = world ? "World Cup · " + (cup.rules === "fifa" ? "Standard" : "Canon") + " · " + cup.size + " teams" : "House Cup";
    summary.replaceChildren(element("strong", "", name + " · " + count + " of " + total + " played"));
    if (world && cup.draw === "custom") {
      const counts = [["country", "country", "countries"], ["house", "house", "houses"], ["custom", "club", "clubs"]];
      const parts = ["Custom draw"];
      for (const [kind, singular, plural] of counts) {
        const n = cup.lineups.filter(slot => slot.id.startsWith(kind + ":")).length;
        if (n) parts.push(n + " " + (n === 1 ? singular : plural));
      }
      summary.append(element("span", "", parts.join(" · ")));
    }
    const round = world && next ? cup.rounds[cup.currentRound - 1] : null;
    const stage = round ? (round.fixtures.length === 1 ? "Final" : round.title) + " · " : "";
    summary.append(element("span", "", next ? stage + "Up next · " + next.team1 + " vs " + next.team2 : "Champion · " + cup.champion));
  }

  function open(isImport) {
    importing = isImport;
    reset();
    usePicker = typeof window.showSaveFilePicker === "function";
    const name = world ? "World Cup" : "House Cup";
    get("cup-files-title").textContent = (importing ? "Import " : "Export ") + name;
    get("cup-file-help").textContent = "Choose a " + name + " JSON file to review before importing.";
    get("cup-import-source").hidden = !importing;
    get("cup-name-label").hidden = importing;
    action.textContent = importing ? "Import tournament" : usePicker ? "Save as…" : "Download JSON";
    if (!importing) {
      describe(getCup());
      filename.value = world ? "world-cup.json" : "house-cup.json";
      note.textContent = world ? "Includes the draw, lineups, badges, standings, bracket and all completed match replays."
        : "Includes all four lineups, badges, standings and match replays.";
      if (!usePicker) note.textContent += " Your browser’s download settings determine where the file is saved.";
      setBusy(true);
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    // Prepare the file now so Save As runs directly inside the next user click.
    if (!importing) request("export");
  }

  function links() {
    const list = world ? countries : houses;
    return Object.fromEntries([...list.querySelectorAll("input:enabled:checked")].map(check =>
      [check.value, preview.linkOptions[check.value]]));
  }

  function reviewChanges() {
    const choices = links();
    const changes = [];
    if (getCup()) changes.push("Replace the open " + (world ? "World Cup" : "House Cup") + " and its replays.");
    const selected = Object.keys(choices);
    const replace = selected.filter(id => choices[id] === "replace");
    if (replace.length) changes.push("Replace " + replace.map(id => localTeams.get(id).name).join(", ") + " in My Teams.");
    const changed = selected.filter(id => choices[id] !== "link");
    if (getFixture().some(team => changed.some(id => preview.localIds[id] === team.catalogueId))) {
      changes.push("Update the Exhibition lineup and clear its current report.");
    }
    const shared = selected.filter(id => world ? localTeams.get(id)?.houseLinked : localTeams.get(id)?.worldLinked);
    if (shared.length) {
      const other = world ? "House Cup" : "World Cup";
      if (shared.some(id => choices[id] === "replace")) changes.push("Update shared lineups in the " + other + " draft.");
      if (preview.nextFixture) changes.push("Lock shared lineups in the " + other + " draft until this cup ends.");
    }
    get("cup-file-changes").textContent = changes.join(" ");
    warning.hidden = !changes.length;
    consent.checked = false;
    const count = selected.length;
    note.textContent = count
      ? count + " of " + preview.lineups.length + " selected for My Teams. " +
        (preview.nextFixture ? "Selected teams stay locked until the cup ends." : "This completed cup adds no locks.")
      : "Unchecked teams stay private to this cup. My Teams stays unchanged.";
    if (world) updateToggle();
    setBusy(false);
  }

  function visibleChoices() {
    return [...countries.querySelectorAll("label:not([hidden]) input:enabled")];
  }

  function updateToggle() {
    const visible = visibleChoices();
    const all = visible.every(box => box.checked);
    toggle.disabled = !visible.length;
    toggle.textContent = (all && visible.length ? "Clear " : "Select ") + (search.value.trim() ? "shown" : "all");
  }

  function filterCountries() {
    const term = teamNameKey(search.value);
    for (const row of countries.querySelectorAll("label")) row.hidden = !row.dataset.name.includes(term);
    for (const group of countries.querySelectorAll("section")) group.hidden = !group.querySelector("label:not([hidden])");
    countries.querySelector("p").hidden = !!countries.querySelector("section:not([hidden])");
    countries.scrollTop = 0;
    updateToggle();
  }

  search.oninput = filterCountries;
  search.onkeydown = event => {
    if (event.key !== "ArrowDown" || event.isComposing) return;
    event.preventDefault();
    visibleChoices()[0]?.focus();
  };
  get("cup-country-skip").onclick = () => (warning.hidden ? action : consent).focus();
  toggle.onclick = () => {
    const visible = visibleChoices();
    const select = visible.some(box => !box.checked);
    for (const box of visible) box.checked = select;
    reviewChanges();
  };

  function showPreview(data) {
    preview = data;
    describe(snapshot);
    // File IDs and local club IDs are independent, even when both say custom:1.
    const catalogue = new Map(getCatalogue().map(entry => [entry.id, entry]));
    for (const [id, localId] of Object.entries(data.localIds)) localTeams.set(id, catalogue.get(localId));
    const labels = {
      link: preview.nextFixture ? "Link matching saved lineup" : "Use matching saved lineup",
      save: "Save to My Teams",
      replace: "Replace saved lineup",
      locked: "In play · Locked",
    };
    const slots = new Map(preview.lineups.map(slot => [slot.name, slot]));
    function teamRow(row, index) {
      const slot = slots.get(row.name);
      const choice = preview.linkOptions[slot.id];
      const card = element("label", "cup-file-team" + (world ? "" : " cup-file-house"));
      card.dataset.name = teamNameKey(slot.name);
      const name = element("strong", "", slot.name);
      const saved = localTeams.get(slot.id);
      const target = saved && saved.name !== slot.name ? " · " + saved.name : "";
      name.append(element("small", "", labels[choice] + target));
      const points = row.points + (row.points === 1 ? " pt" : " pts");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = slot.id;
      check.checked = false;
      check.disabled = choice === "locked";
      card.append(element("span", "", index + 1), cupCrest(slot), name, element("span", "", points), check);
      return card;
    }
    if (world) {
      countries.hidden = tools.hidden = false;
      for (const round of preview.rounds) {
        if (!round.standings) continue;
        const group = element("section");
        group.append(element("h3", "", round.title), ...round.standings.map(teamRow));
        countries.append(group);
      }
      countries.append(element("p", "", "No matching teams."));
      filterCountries();
    } else {
      houses.append(...preview.standings.map(teamRow));
    }
    action.textContent = preview.nextFixture ? "Continue cup" : "Open results";
    reviewChanges();
    const first = world ? search : houses.querySelector("input:enabled");
    (first || (warning.hidden ? action : consent)).focus({ preventScroll: true });
    dialog.scrollTop = world ? 0 : Math.min(summary.offsetTop, dialog.scrollHeight - dialog.clientHeight);
  }

  source.addEventListener("change", async () => {
    const file = source.files[0];
    clearPreview();
    action.textContent = "Import tournament";
    if (!file) return;
    if (file.size > sizeLimit) return fail("Choose a tournament file up to 64 MB.");
    setBusy(true);
    summary.textContent = "Checking tournament…";
    let problem = "Choose a valid " + (world ? "World Cup" : "House Cup") + " JSON file.";
    try {
      const data = JSON.parse(await file.text());
      if (data?.type !== "quidditch-tournament" || !Array.isArray(data.lineups)) throw new Error();
      if (data.format !== (world ? "world-cup" : "house-cup")) {
        if (data.format === (world ? "house-cup" : "world-cup")) {
          problem = "Open " + (world ? "House Cup" : "World Cup") + " to import this tournament.";
        }
        throw new Error();
      }
      if (world ? ![16, 32, 64].includes(data.lineups.length) : data.lineups.length !== 4) throw new Error();
      // Check browser decoding without re-encoding the saved PNG or changing link comparisons.
      problem = "A team badge could not be decoded. Choose a file with valid PNG badges.";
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
    if (world && data.snapshot.draw === "custom") describe(data.snapshot);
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

  houses.onchange = countries.onchange = reviewChanges;
  consent.onchange = () => setBusy(false);
  filename.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) action.click();
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => { if (!dialog.open) reset(); };
  return { connect, accept, fail };
}
