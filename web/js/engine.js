// Resolve against the checkout, including when hosted under a project subpath.
const root = new URL("../../", import.meta.url);
const files = [
  "engine/__init__.py",
  "engine/simulation.py",
  "models.py",
  "random_factors.py",
  "results.py",
  "DenSKo.json",
  "web/python/bridge.py",
];

export async function loadEngine(runtime) {
  await Promise.all(files.map(async (path) => {
    const response = await fetch(new URL(path, root));
    if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
    const target = "/simulator/" + path;
    runtime.FS.mkdirTree(target.slice(0, target.lastIndexOf("/")));
    runtime.FS.writeFile(target, new Uint8Array(await response.arrayBuffer()));
  }));

  // Only JSON strings cross the Python boundary, so no Python proxies escape.
  const teams = runtime.runPython(`
import json, sys
sys.path.insert(0, "/simulator")
from web.python.bridge import load_teams, simulate_match_json
teams = load_teams()
json.dumps([team.to_dict() for team in teams])
`);
  return {
    teams: JSON.parse(teams),
    simulate: () => JSON.parse(runtime.runPython("simulate_match_json(teams)")),
  };
}
