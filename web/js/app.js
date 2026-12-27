"use strict";

const statusHeading = document.querySelector("#status");
const message = document.querySelector("#message");
const retry = document.querySelector("#retry");
const browser = document.querySelector("#browser");
const workerCheck = document.querySelector("#worker");
const python = document.querySelector("#python");
const startupTimeout = 90000;

let worker;
let timer;

function fail(check, explanation, canRetry = true) {
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  check.dataset.state = "failed";
  statusHeading.textContent = "Startup interrupted";
  message.textContent = explanation;
  retry.hidden = !canRetry;
}

function start() {
  retry.hidden = true;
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
      case "ready":
        clearTimeout(timer);
        python.textContent = "Python " + data.pythonVersion;
        python.dataset.state = "done";
        statusHeading.textContent = "Ready";
        message.textContent = "Python is running in your browser.";
        break;
      case "error":
        fail(pending, "Python could not load. Check your connection and access to cdn.jsdelivr.net.");
        break;
    }
  };
  active.postMessage({ type: "init" });
}

retry.addEventListener("click", start);
start();
