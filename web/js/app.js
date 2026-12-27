"use strict";

const statusHeading = document.querySelector("#status");
const message = document.querySelector("#message");
const retry = document.querySelector("#retry");
const checks = document.querySelector("ol");
const browser = document.querySelector("#browser");
const workerCheck = document.querySelector("#worker");
const python = document.querySelector("#python");
const engine = document.querySelector("#engine");
const fixture = document.querySelector("#fixture");
const score = document.querySelector("#score");
const simulate = document.querySelector("#simulate");
const report = document.querySelector("#report");
const result = document.querySelector("#result");
const startupTimeout = 90000;

let worker;
let timer;

function fail(check, explanation, canRetry = true) {
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  checks.hidden = false;
  check.dataset.state = "failed";
  statusHeading.textContent = simulate.hidden ? "Startup interrupted" : "Match interrupted";
  simulate.hidden = true;
  message.textContent = explanation;
  retry.hidden = !canRetry;
}

function start() {
  retry.hidden = true;
  fixture.hidden = true;
  score.hidden = true;
  report.hidden = true;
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
    worker = new Worker("js/worker.js", { type: "module" });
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
      case "ready":
        clearTimeout(timer);
        engine.dataset.state = "done";
        statusHeading.textContent = "Ready";
        fixture.textContent = data.teams.map(team => team.name).join(" vs ");
        fixture.hidden = false;
        message.textContent = "Both teams are ready to play.";
        simulate.textContent = "Simulate match";
        simulate.disabled = false;
        simulate.hidden = false;
        break;
      case "result":
        clearTimeout(timer);
        showResult(data.result);
        break;
      case "error":
        if (data.phase === "match") {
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

function showResult(match) {
  checks.hidden = true;
  statusHeading.textContent = "Match complete";
  score.textContent = match.team1_score + " – " + match.team2_score;
  score.hidden = false;
  message.textContent = match.duration + " min · " + match.events.at(-1).description;
  result.textContent = JSON.stringify(match, null, 2);
  report.hidden = false;
  simulate.textContent = "Simulate again";
  simulate.disabled = false;
}

simulate.addEventListener("click", () => {
  simulate.disabled = true;
  score.hidden = true;
  report.open = false;
  report.hidden = true;
  result.textContent = "";
  statusHeading.textContent = "Playing…";
  message.textContent = "Simulating a fresh match.";
  timer = setTimeout(() => fail(engine, "The match took too long. Try restarting the engine."), 30000);
  worker.postMessage({ type: "simulate" });
});

retry.addEventListener("click", start);
start();
