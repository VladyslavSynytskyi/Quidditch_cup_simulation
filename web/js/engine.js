// Resolve against the checkout, including when hosted under a project subpath.
const root = new URL("../../", import.meta.url);

async function fetchFile(path) {
  const response = await fetch(new URL(path, root));
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
  return response;
}

export async function loadEngine(runtime) {
  const manifest = await fetchFile("web/engine-files.json");
  const files = await manifest.json();
  await Promise.all(files.map(async (path) => {
    const response = await fetchFile(path);
    const target = "/simulator/" + path;
    runtime.FS.mkdirTree(target.slice(0, target.lastIndexOf("/")));
    runtime.FS.writeFile(target, new Uint8Array(await response.arrayBuffer()));
  }));

  // Only JSON strings cross the Python boundary, so no Python proxies escape.
  const setup = runtime.runPython(`
import sys
sys.path.insert(0, "/simulator")
from web.python.bridge import load_teams, setup_json, simulate_match_json
teams = load_teams()
setup_json(teams)
`);
  return {
    setup: JSON.parse(setup),
    simulate: () => JSON.parse(runtime.runPython("simulate_match_json(teams)")),
  };
}
