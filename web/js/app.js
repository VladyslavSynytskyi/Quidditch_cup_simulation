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
const startupTimeout = 90000;

let worker;
let timer;
let catalogue;
const matchView = createMatchView(setBusy);
const navigationView = createNavigation(matchView.pause);

function requestUpdate(request, label) {
  setBusy(true);
  timer = setTimeout(() => fail(engine, label + " timed out. Try restarting the engine."), 30000);
  worker.postMessage(request);
}
const teamFiles = createTeamFiles(request => requestUpdate(request, "Import"));
const editor = createLineupEditor(request => requestUpdate(request, "Lineup update"));
const picker = createTeamPicker(ids => {
  document.getElementById("selection-error").hidden = true;
  requestUpdate({ type: "select", ids }, "Team selection");
});

function setBusy(busy) {
  simulate.disabled = busy;
  const replay = document.getElementById("replay");
  replay.disabled = busy || replay.hidden;
  picker.setBusy(busy);
  editor.setBusy(busy);
  teamFiles.setBusy(busy);
}

function fail(check, explanation, canRetry = true) {
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  matchView.stop();
  statusHeading.textContent = matchPage.hidden ? "Startup interrupted" : "Match interrupted";
  matchPage.hidden = true;
  startup.hidden = false;
  document.querySelector("dialog[open]")?.close();
  check.dataset.state = "failed";
  message.textContent = explanation;
  retry.hidden = !canRetry;
}

function start() {
  retry.hidden = true;
  engine.dataset.state = "waiting";
  statusHeading.textContent = "Starting up…";
  message.textContent = "Connecting to the background worker…";
  python.textContent = "Python runtime";
  python.dataset.state = "waiting";

  if (location.protocol === "file:") {
    fail(browser, "Run python -m http.server 8000 from the project folder, then open http://localhost:8000/web/.", false);
    return;
  }
  if (!window.Worker || !window.WebAssembly) {
    fail(browser, "Open this page in a browser with Web Workers and WebAssembly enabled.", false);
    return;
  }

  browser.dataset.state = "done";
  workerCheck.dataset.state = "loading";
  try {
    worker = new Worker("js/worker.js?v=2", { type: "module" });
  } catch {
    fail(workerCheck, "The browser could not start the worker. Check your site permissions.");
    return;
  }

  const active = worker;
  let pending = workerCheck;
  timer = setTimeout(() => {
    fail(pending, "Startup took too long. Check your connection and try again.");
  }, startupTimeout);

  active.onerror = () => {
    if (worker === active) {
      fail(pending, "The background worker stopped unexpectedly. Try starting it again.");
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
        message.textContent = "The first download may take a moment.";
        break;
      case "python":
        python.textContent = "Python " + data.pythonVersion;
        python.dataset.state = "done";
        pending = engine;
        engine.dataset.state = "loading";
        statusHeading.textContent = "Loading match engine…";
        message.textContent = "Preparing the teams.";
        break;
      case "draft":
        clearTimeout(timer);
        setBusy(false);
        editor.applySkills(data.skills);
        break;
      case "ready":
      case "selected":
      case "imported":
      case "lineup-saved":
        clearTimeout(timer);
        engine.dataset.state = "done";
        if (data.type === "ready") catalogue = data.catalogue;
        if (data.type === "imported") teamFiles.accept(data.entries);
        if (data.type === "lineup-saved") editor.saveBadge();
        teamFiles.setTeams(data.teams, catalogue);
        picker.setTeams(data.teams, catalogue);
        matchView.prepare(data.teams, catalogue);
        setBusy(false);
        editor.setTeams(data.teams, catalogue);
        document.getElementById("selection-error").hidden = true;
        startup.hidden = true;
        matchPage.hidden = false;
        navigationView.setCatalogue(catalogue);
        if (data.type === "selected" || data.type === "imported") simulate.focus({ preventScroll: true });
        break;
      case "result":
        clearTimeout(timer);
        matchView.play(data.result);
        break;
      case "error":
        if (data.phase === "import") {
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
          fail(engine, "Could not load the match engine or teams. Start the server from the project root and try again.");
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

retry.addEventListener("click", start);
start();
