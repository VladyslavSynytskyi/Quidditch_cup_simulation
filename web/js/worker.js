import { loadEngine } from "./engine.js?v=11";

const runtimeURL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
let engine;
let initializing = false;

self.onmessage = async ({ data }) => {
  if ((data.type === "cup" || data.type === "world-cup") && engine) {
    try {
      self.postMessage({ type: data.type, action: data.action, ...engine.cup(data) });
    } catch (error) {
      console.error("Tournament command failed", error);
      self.postMessage({ type: "error", phase: data.type, action: data.action });
    }
    return;
  }
  if (data.type === "lock" && engine) {
    engine.lock(data.value);
    return;
  }
  if (data.type === "import-teams" && engine) {
    try {
      self.postMessage({ type: "imported", ...engine.importTeams(data.teams, data.side, data.collectionOnly) });
    } catch (error) {
      console.error("Team import failed", error);
      self.postMessage({ type: "error", phase: "import" });
    }
    return;
  }
  if (["new-roster", "draft", "save-lineup", "remove-team"].includes(data.type) && engine) {
    try {
      if (data.type === "new-roster") {
        self.postMessage({ type: "new-roster", team: engine.newRoster() });
      } else if (data.type === "draft") {
        self.postMessage({ type: "draft", skills: engine.draft(data.id) });
      } else if (data.type === "remove-team") {
        self.postMessage({ type: "team-removed", ...engine.removeTeam(data.id, data.replacement) });
      } else {
        self.postMessage({ type: "lineup-saved", ...engine.saveLineup(data.lineup) });
      }
    } catch (error) {
      console.error("Lineup update failed", error);
      self.postMessage({ type: "error", phase: "lineup" });
    }
    return;
  }
  if (data.type === "select" && engine) {
    try {
      self.postMessage({ type: "selected", teams: engine.select(data.ids) });
    } catch (error) {
      console.error("Team selection failed", error);
      self.postMessage({ type: "error", phase: "selection" });
    }
    return;
  }
  if (data.type === "simulate" && engine) {
    try {
      engine.lock(true);
      self.postMessage({ type: "result", result: engine.simulate() });
    } catch (error) {
      console.error("Match simulation failed", error);
      self.postMessage({ type: "error", phase: "match" });
    }
    return;
  }
  if (data.type !== "init" || initializing || engine) return;
  initializing = true;
  self.postMessage({ type: "connected" });
  let phase = "python";
  try {
    const { loadPyodide } = await import(runtimeURL + "pyodide.mjs");
    const runtime = await loadPyodide({ indexURL: runtimeURL });
    const pythonVersion = runtime.runPython("import sys\nsys.version.split()[0]");
    self.postMessage({ type: "python", pythonVersion });
    phase = "engine";
    engine = await loadEngine(runtime);
    self.postMessage({ type: "ready", ...engine.setup });
  } catch (error) {
    console.error("Startup failed", error);
    self.postMessage({ type: "error", phase });
  } finally {
    initializing = false;
  }
};
