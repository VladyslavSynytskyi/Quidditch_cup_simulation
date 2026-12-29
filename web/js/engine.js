// Resolve against the checkout, including when hosted under a project subpath.
const root = new URL("../../", import.meta.url);
const version = new URL(import.meta.url).search;

async function fetchFile(path) {
  // Revalidate local engine files so an older Python bridge can't outlive the worker API.
  const url = new URL(path, root);
  url.search = version;
  const response = await fetch(url, { cache: "no-cache" });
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
import json
from web.python.bridge import MatchSetup, random_roster, simulate_match_json
from web.python.house_cup import HouseCupSession
from web.python.world_cup import WorldCupSession
fixture = MatchSetup()
house_cup = HouseCupSession(fixture)
world_cup = WorldCupSession(fixture)
fixture.setup_json()
`);
  return {
    setup: JSON.parse(setup),
    cup(request) {
      runtime.globals.set("cup_request", JSON.stringify(request));
      try {
        const command = request.type === "world-cup"
          ? "world_cup.command_json(cup_request, report_file_errors=True)"
          : "house_cup.command_json(cup_request, report_file_errors=True)";
        return JSON.parse(runtime.runPython(command));
      } finally {
        runtime.globals.delete("cup_request");
      }
    },
    importTeams(teams, side, collectionOnly) {
      runtime.globals.set("team_file", JSON.stringify({ teams, side, collectionOnly }));
      return JSON.parse(runtime.runPython("fixture.import_teams_json(team_file)"));
    },
    select(ids) {
      runtime.globals.set("selection", JSON.stringify(ids));
      return JSON.parse(runtime.runPython("fixture.select_json(selection)"));
    },
    draft(id) {
      runtime.globals.set("team_id", id || "");
      return JSON.parse(runtime.runPython("fixture.draft_json(team_id or None)"));
    },
    saveLineup(lineup) {
      runtime.globals.set("lineup", JSON.stringify(lineup));
      return JSON.parse(runtime.runPython("fixture.save_lineup_json(lineup)"));
    },
    removeTeam(id, replacement) {
      runtime.globals.set("removal", JSON.stringify({ id, replacement }));
      return JSON.parse(runtime.runPython("fixture.remove_team_json(removal)"));
    },
    newRoster: () => JSON.parse(runtime.runPython('json.dumps(random_roster("").to_dict())')),
    lock: value => runtime.runPython(value ? "fixture.locked = True" : "fixture.locked = False"),
    simulate: () => JSON.parse(runtime.runPython("simulate_match_json(fixture.teams)")),
  };
}
