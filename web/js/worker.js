import { loadEngine } from "./engine.js?v=13";

const runtimeURL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
let engine;
let initializing = false;

const lineupCommands = new Map([
  ["new-roster", () => ({ type: "new-roster", team: engine.newRoster() })],
  ["draft", ({ id }) => ({ type: "draft", skills: engine.draft(id) })],
  ["save-lineup", ({ lineup }) => ({ type: "lineup-saved", ...engine.saveLineup(lineup) })],
  ["remove-team", ({ id, replacement }) => ({ type: "team-removed", ...engine.removeTeam(id, replacement) })],
]);

function reply(failure, label, run) {
  try {
    self.postMessage(run());
  } catch (error) {
    console.error(label, error);
    self.postMessage({ type: "error", ...failure });
  }
}

function handleCommand(data) {
  const lineup = lineupCommands.get(data.type);
  if (lineup) {
    return reply({ phase: "lineup" }, "Lineup update failed", () => lineup(data));
  }

  switch (data.type) {
    case "cup":
    case "world-cup":
      return reply({ phase: data.type, action: data.action }, "Tournament command failed", () => ({
        type: data.type, action: data.action, ...engine.cup(data),
      }));
    case "import-teams":
      return reply({ phase: "import" }, "Team import failed", () => ({
        type: "imported", ...engine.importTeams(data.teams, data.side, data.collectionOnly),
      }));
    case "select":
      return reply({ phase: "selection" }, "Team selection failed", () => ({
        type: "selected", teams: engine.select(data.ids),
      }));
    case "simulate":
      return reply({ phase: "match" }, "Match simulation failed", () => {
        engine.lock(true);
        return { type: "result", result: engine.simulate() };
      });
    case "lock":
      // Playback changes the lock without waiting for a reply.
      engine.lock(data.value);
  }
}

async function initialize() {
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
}

self.onmessage = async ({ data }) => {
  if (engine) handleCommand(data);
  else if (data.type === "init" && !initializing) await initialize();
};
