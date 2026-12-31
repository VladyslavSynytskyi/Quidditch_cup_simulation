"use strict";

const statusHeading = document.querySelector("#status");
const message = document.querySelector("#message");
const retry = document.querySelector("#retry");
const startup = document.querySelector("#startup");
const matchPage = document.querySelector("#match");
const browser = document.querySelector("#browser");
const workerCheck = document.querySelector("#worker");
const python = document.querySelector("#python");
const engine = document.querySelector("#engine");
const simulate = document.querySelector("#simulate");
const cupPrompts = document.getElementById("cup-prompts");
const startupTimeout = 90000;

let worker;
let timer;
let catalogue, fixture;
let playing = false;
const matchView = createMatchView(setPlaying);

function requestUpdate(request, label) {
  setBusy(true);
  timer = setTimeout(() => fail(engine, label + " timed out. Try restarting the engine."), 30000);
  worker.postMessage(request);
}
const teamFiles = createTeamFiles(request => requestUpdate(request, "Import"));
const editor = createLineupEditor(request => requestUpdate(request, "Lineup update"));
const cupFiles = createCupFiles(() => fixture, () => catalogue);
const picker = createTeamPicker(ids => {
  document.getElementById("selection-error").hidden = true;
  requestUpdate({ type: "select", ids }, "Team selection");
});
const worldView = createWorldCupView(request => requestUpdate(request, "World Cup"), editor.openCup, cupFiles, picker.show);
const cupView = createCupView(request => requestUpdate(request, "House Cup"), editor.openCup, cupFiles, worldView.pause);
const navigationView = createNavigation(matchView.pause, () => {
  cupView.pause();
  worldView.pause();
}, entry => editor.openDirectory(entry));

function updateLocks(cupIds, type) {
  for (const entry of catalogue) {
    if (cupIds) entry[type === "world-cup" ? "worldLocked" : "houseLocked"] = cupIds.includes(entry.id);
    entry.cupLocked = entry.houseLocked || entry.worldLocked;
    entry.exhibitionLocked = playing && fixture.some(t => t.catalogueId === entry.id);
    entry.locked = entry.cupLocked || entry.exhibitionLocked;
  }
}

function setPlaying(value) {
  playing = value;
  worker.postMessage({ type: "lock", value });
  updateLocks();
  cupView.setTeams(catalogue);
  worldView.setTeams(catalogue);
  setBusy(false);
  navigationView.setCatalogue(catalogue);
}

function setBusy(busy) {
  simulate.disabled = busy || playing;
  const replay = document.getElementById("replay");
  replay.disabled = busy || playing || replay.hidden;
  picker.setBusy(busy || playing);
  editor.setBusy(busy, playing);
  teamFiles.setBusy(busy, playing);
  navigationView.setBusy(busy);
  cupView.setBusy(busy);
  worldView.updateTools();
}

function fail(check, explanation, canRetry = true) {
  const interrupted = !matchPage.hidden;
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  matchView.stop();
  cupView.stop();
  worldView.stop();
  statusHeading.textContent = interrupted ? "Session interrupted" : "Startup interrupted";
  matchPage.hidden = true;
  startup.hidden = false;
  for (const modal of document.querySelectorAll("dialog[open]")) modal.close();
  check.dataset.state = "failed";
  message.textContent = explanation + (interrupted ? " Restarting opens a new session. You can import previously exported teams and cups." : "");
  retry.textContent = interrupted ? "Start new session" : "Try again";
  retry.hidden = !canRetry;
  if (canRetry) retry.focus();
}

function start() {
  retry.hidden = true;
  engine.dataset.state = "waiting";
  statusHeading.textContent = "Starting up…";
  message.textContent = "Connecting to the background worker…";
  python.textContent = "Python runtime";
  python.dataset.state = "waiting";

  if (location.protocol === "file:") {
    fail(browser, "Open the hosted simulator or serve the project folder with python -m http.server 8000 --bind 127.0.0.1 and visit http://127.0.0.1:8000/web/.", false);
    return;
  }
  if (!window.Worker || !window.WebAssembly) {
    fail(browser, "Open this page in a browser with Web Workers and WebAssembly enabled.", false);
    return;
  }

  browser.dataset.state = "done";
  workerCheck.dataset.state = "loading";
  try {
    worker = new Worker("js/worker.js?v=13", { type: "module" });
  } catch {
    fail(workerCheck, "The browser could not start the worker. Check your site permissions.");
    return;
  }

  const active = worker;
  let pending = workerCheck;
  timer = setTimeout(() => {
    fail(pending, pending === python
      ? "The Python download timed out. Check your connection and access to cdn.jsdelivr.net."
      : "Startup took too long. Check your connection and try again.");
  }, startupTimeout);

  active.onerror = () => {
    if (worker === active) {
      fail(pending, pending === workerCheck
        ? "The background worker could not load. Check your connection and allow this site to run workers."
        : "The background worker stopped unexpectedly. Try starting it again.");
    }
  };
  active.onmessage = ({ data }) => {
    if (worker !== active) return;
    switch (data.type) {
      case "connected":
        workerCheck.dataset.state = "done";
        pending = python;
        python.dataset.state = "loading";
        statusHeading.textContent = "Loading Python…";
        message.textContent = "Downloading Python from jsDelivr. The first visit may take a moment.";
        break;
      case "python":
        python.textContent = "Python " + data.pythonVersion;
        python.dataset.state = "done";
        pending = engine;
        engine.dataset.state = "loading";
        statusHeading.textContent = "Loading match engine…";
        message.textContent = "Preparing the teams.";
        break;
      case "new-roster":
        clearTimeout(timer);
        setBusy(false);
        editor.startDraft(data.team);
        break;
      case "draft":
        clearTimeout(timer);
        setBusy(false);
        editor.applySkills(data.skills);
        break;
      case "ready":
      case "selected":
      case "imported":
      case "team-removed":
      case "lineup-saved":
      case "cup":
      case "world-cup":
        clearTimeout(timer);
        engine.dataset.state = "done";
        if (data.type === "ready") {
          catalogue = data.catalogue;
          playing = false;
          cupView.reset();
          worldView.reset();
        }
        const previous = data.entry && catalogue.find(e => e.id === data.entry.id);
        const showSaved = data.type === "imported" || (data.entry?.players &&
          (!previous?.players || previous.name !== data.entry.name));
        if (data.type === "imported") teamFiles.accept(data.entries);
        if (data.action === "restore" && data.entries) {
          for (const entry of data.entries) {
            const saved = catalogue.find(e => e.id === entry.id);
            if (saved) Object.assign(saved, entry);
            else catalogue.push(entry);
          }
        }
        if (data.entry || data.releasedId) editor.accept(data.entry, data.releasedId);
        if (data.teams) {
          fixture = data.teams;
          for (const entry of catalogue) {
            if (!entry.players && !fixture.some(t => t.catalogueId === entry.id)) delete entry.badge;
          }
          teamFiles.setTeams(fixture, catalogue);
          picker.setTeams(fixture, catalogue);
          matchView.prepare(fixture, catalogue);
        }
        if (data.lockedIds) updateLocks(data.lockedIds, data.type);
        setBusy(false);
        editor.setTeams(fixture, catalogue);
        if (data.type === "cup") cupView.accept(data, catalogue);
        else cupView.setTeams(catalogue, data.releasedId);
        if (data.type === "world-cup") worldView.accept(data, catalogue);
        else worldView.setTeams(catalogue, data.releasedId);
        document.getElementById("selection-error").hidden = true;
        startup.hidden = true;
        matchPage.hidden = false;
        navigationView.setCatalogue(catalogue, showSaved, data.entry?.id || data.releasedId || data.entries?.[0]?.id);
        if (data.teams && (data.type === "selected" || data.type === "imported") &&
            !document.getElementById("exhibition-view").hidden) simulate.focus();
        break;
      case "result":
        clearTimeout(timer);
        matchView.play(data.result);
        break;
      case "error":
        if (data.phase === "cup" || data.phase === "world-cup") {
          clearTimeout(timer);
          setBusy(false);
          if (document.getElementById("lineup-editor").open) editor.showError();
          else if (data.phase === "world-cup") worldView.showError(data.action);
          else cupView.showError(data.action);
        } else if (data.phase === "import") {
          clearTimeout(timer);
          setBusy(false);
          teamFiles.showError();
        } else if (data.phase === "lineup") {
          clearTimeout(timer);
          setBusy(false);
          editor.showError();
        } else if (data.phase === "selection") {
          clearTimeout(timer);
          setBusy(false);
          document.getElementById("selection-error").hidden = false;
        } else if (data.phase === "match") {
          fail(engine, "The match could not finish. Try restarting the engine.");
        } else if (data.phase === "engine") {
          fail(engine, "Could not load the match engine or team data. Check your connection and try again. If this continues, the site may be missing files.");
        } else {
          fail(pending, "Python could not load. Check your connection and access to cdn.jsdelivr.net.");
        }
        break;
    }
  };
  active.postMessage({ type: "init" });
}

simulate.addEventListener("click", () => {
  setBusy(true);
  simulate.querySelector("b").textContent = "Simulating…";
  timer = setTimeout(() => fail(engine, "The match took too long. Try restarting the engine."), 30000);
  worker.postMessage({ type: "simulate" });
});

// Draw controls can be rebuilt while the preference stays unchanged.
function updateCupPromptButton(button) {
  button.dataset.cupPrompt = "";
  if (cupPrompts.checked) button.setAttribute("aria-haspopup", "dialog");
  else button.removeAttribute("aria-haspopup");
}

function setupPreferences() {
  const dialog = document.getElementById("preferences-dialog");
  const options = dialog.querySelector("form").elements.motion;
  const device = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionKey = "quidditch.reduceMotion";
  const promptsKey = "quidditch.skipCupPrompts";

  function applyPrompts() {
    document.querySelectorAll("[data-cup-prompt]").forEach(updateCupPromptButton);
  }

  function applyMotion() {
    const reduced = device.matches || options.value === "reduce";
    document.documentElement.dataset.motion = reduced ? "reduced" : "standard";
    if (reduced) document.dispatchEvent(new Event("reducemotion"));
    document.getElementById("device-motion").textContent = device.matches
      ? "Your device currently reduces motion." : "Your device currently allows animations.";
  }

  try {
    if (localStorage.getItem(motionKey) === "true") options.value = "reduce";
    cupPrompts.checked = localStorage.getItem(promptsKey) !== "true";
  } catch {
    // The device preference still works when storage is blocked.
  }
  applyMotion();
  applyPrompts();
  device.addEventListener("change", applyMotion);
  dialog.addEventListener("change", event => {
    const prompts = event.target === cupPrompts;
    if (prompts) applyPrompts();
    else applyMotion();
    const key = prompts ? promptsKey : motionKey;
    const override = prompts ? !cupPrompts.checked : options.value === "reduce";
    const warning = document.getElementById("preferences-warning");
    try {
      if (override) localStorage.setItem(key, "true");
      else localStorage.removeItem(key);
      warning.hidden = true;
    } catch {
      warning.hidden = false;
    }
  });
  document.getElementById("preferences").addEventListener("click", () => {
    dialog.showModal();
    dialog.querySelector(":checked").focus();
  });
}

setupPreferences();
document.getElementById("rules").addEventListener("click", () => document.getElementById("rules-dialog").showModal());
if (!document.querySelector("head [data-failed]")) {
  retry.addEventListener("click", start);
  start();
}
