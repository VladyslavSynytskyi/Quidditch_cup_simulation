"use strict";

// Exercise the real page, worker and Python runtime without a test framework.
const app = document.querySelector("iframe");
const results = document.querySelector("#results");
const get = id => app.contentDocument.getElementById(id);
const find = selector => app.contentDocument.querySelectorAll(selector);

function check(condition, name) {
  if (!condition) throw new Error(name);
  results.textContent += "\nPASS " + name;
}

function waitFor(condition, label) {
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(inspect);
    const timer = setTimeout(() => finish("Timed out waiting for " + label), 95000);
    function finish(error) {
      observer.disconnect();
      clearTimeout(timer);
      if (error) reject(new Error(error));
      else resolve();
    }
    function inspect() {
      if (!get("retry").hidden) finish(get("message").textContent);
      else if (condition()) finish();
    }
    observer.observe(app.contentDocument.body, { attributes: true, childList: true, subtree: true });
    inspect();
  });
}

function select(id, value) {
  get(id).value = value;
  get(id).dispatchEvent(new Event("change"));
}

function report() {
  return ["phase", "outcome", "score", "stats", "events", "factors"].map(id => get(id).textContent).join("\n");
}

async function play() {
  get("simulate").click();
  await waitFor(() => !get("playback").hidden, "match playback");
  get("pause").click();
}

async function checkPicker() {
  const search = get("team-search");
  const options = get("team-options");
  const option = id => options.querySelector('[data-id="' + id + '"]');
  const filter = kind => get("team-filters").querySelector('[data-kind="' + kind + '"]').click();
  function query(text) {
    search.value = text;
    search.dispatchEvent(new Event("input"));
  }
  async function selected() {
    await waitFor(() => !get("simulate").disabled, "the selected lineups");
    if (!get("selection-error").hidden) throw new Error(get("selection-error").textContent);
  }

  const previous = report();
  get("change-home").click();
  check(get("picker").open && options.childElementCount === 241 &&
        option("country:DNK").disabled && option("country:KOR").disabled,
        "Picker lists the full catalogue and prevents duplicate teams");
  check(options.scrollWidth <= options.clientWidth, "Picker fits a mobile viewport");
  filter("country");
  check(options.childElementCount === 237, "Country filter includes every territory");
  query("no-such-country");
  check(!options.querySelector("button") && options.textContent.includes("No teams") &&
        get("random-team").disabled, "An empty search explains how to recover and disables random selection");
  query("South Korea");
  check(get("random-team").disabled, "Random selection cannot choose the opponent");
  get("picker").querySelector("form button").click();
  check(!get("picker").open && report() === previous && !get("replay").hidden,
        "Cancelling selection keeps the report and replay");

  get("change-home").click();
  filter("house");
  check(options.childElementCount === 4, "Reopening resets search and shows all four houses when filtered");
  query("RAVEN");
  option("house:ravenclaw").click();
  await selected();
  check(get("home").textContent === "Ravenclaw" && get("away").textContent === "South Korea" &&
        get("score").textContent === "vs" && !get("lineups").hidden && get("replay").hidden &&
        !find(".event, .stat, .condition").length, "Changing teams resets the finished match");
  const lineup = find(".roster.home")[0].textContent;
  get("change-away").click();
  query(" can ");
  check(options.firstElementChild === option("country:CAN"), "Exact country codes rank above partial names");
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await selected();
  check(get("away").textContent === "Canada" && find(".player").length === 14 &&
        find(".roster.home")[0].textContent === lineup, "Keyboard selection updates only the chosen lineup");
  await play();
  check(!get("change-home").getClientRects().length && !get("shuffle").getClientRects().length,
        "Team changes are hidden during playback");
  get("skip").click();
  check(find("#stats .home")[0].textContent === "Ravenclaw" && find("#stats .away")[0].textContent === "Canada",
        "The engine plays the selected house and country");
  const selectedReport = report();
  get("replay").click();
  get("skip").click();
  check(report() === selectedReport, "The selected fixture replays exactly");
  const awayLineup = find(".roster.away")[0].textContent;
  get("change-home").click();
  filter("house");
  get("random-team").click();
  await selected();
  check(["Gryffindor", "Slytherin", "Hufflepuff"].includes(get("home").textContent) &&
        find(".roster.away")[0].textContent === awayLineup && get("replay").hidden,
        "Random house at full time changes only the home team");
  const homeLineup = find(".roster.home")[0].textContent;
  get("change-away").click();
  query("JPN");
  get("random-team").click();
  await selected();
  check(get("away").textContent === "Japan" && find(".roster.home")[0].textContent === homeLineup,
        "Random away team respects search and leaves the home lineup intact");
  get("change-home").click();
  option("country:VCT").click();
  await selected();
  check(app.contentDocument.documentElement.scrollWidth <= app.clientWidth,
        "Long team names fit a mobile viewport");
  await play();
  get("skip").click();
  check(["replay", "simulate", "shuffle"].every(id => get(id).getClientRects().length && !get(id).disabled),
        "Full time offers replay, rematch and a new random matchup");
  get("shuffle").click();
  await selected();
  const pair = [get("home").textContent, get("away").textContent];
  check(pair[0] !== pair[1] && pair.every(name => !["Saint Vincent and the Grenadines", "Japan"].includes(name)) &&
        find(".player").length === 14 && !get("lineups").hidden && get("replay").hidden &&
        !find(".event").length && get("score").textContent === "vs",
        "Full-time shuffle replaces both teams and shows the new lineups before kickoff");
  get("shuffle").click();
  await selected();
  check(!pair.includes(get("home").textContent) && !pair.includes(get("away").textContent),
        "The new matchup can be shuffled again before kickoff");
}

async function run() {
  await waitFor(() => !get("match").hidden, "the engine");
  check(find(".player").length === 14 && get("home").textContent === "Denmark" &&
        get("away").textContent === "South Korea", "Worker loads both complete rosters");
  const homeBadge = get("home-badge");
  const awayBadge = get("away-badge");
  await Promise.all([homeBadge.decode(), awayBadge.decode()]);
  check(homeBadge.src.endsWith("/assets/flags/DNK.svg") && awayBadge.src.endsWith("/assets/flags/KOR.svg"),
        "Legacy rosters use the same flag directory as all other countries");
  check([homeBadge, awayBadge].every(image =>
    app.contentWindow.getComputedStyle(image.parentElement).backgroundImage.includes("/assets/shield.svg") &&
    app.contentWindow.getComputedStyle(image).maskImage.includes("/assets/field.svg")),
    "Both starting teams use the shared shield and mask");
  const identify = app.contentWindow.teamIdentity;
  const catalogue = [{ id: "country:KOR", name: "South Korea" }, { id: "country:DNK", name: "Denmark" }];
  check(identify({ name: "Danmark", catalogueId: "country:DNK" }, catalogue).badge === "assets/flags/DNK.svg",
        "Badge selection follows the ID even when a team is renamed");
  const custom = identify({ name: "Denmark", catalogueId: null }, catalogue);
  check(custom.id === null && custom.badge === "assets/neutral.svg" &&
        identify({ name: "Unknown" }, catalogue).badge === custom.badge,
        "Custom and unknown teams can use a neutral badge");
  const image = app.contentDocument.createElement("img");
  const showBadge = app.contentWindow.showBadge;
  for (const [id, file] of [["country:JPN", "flags/JPN"], ["house:ravenclaw", "houses/ravenclaw"]]) {
    showBadge(image, identify({ catalogueId: id }, [{ id }]));
    await image.decode();
    check(image.src.endsWith("/assets/" + file + ".svg"), "Local artwork loads for " + id);
  }
  showBadge(image, identify({ name: "Denmark" }, catalogue));
  image.dispatchEvent(new Event("error"));
  await image.decode();
  check(image.src.endsWith("/assets/neutral.svg") && image.onerror === null,
        "Missing artwork falls back once to the neutral shield");
  check(get("speed").value === "1", "Playback defaults to 1×");
  await play();
  check(get("score").textContent === "0 – 0" && !find(".event").length, "No early score or highlights");
  select("speed", "8");
  get("next").click();
  // A Snitch catch can be the first event, so the first step can also end the game.
  check(find(".event").length === 1, "Manual step reveals exactly one play");
  if (!get("playback").hidden) get("skip").click();

  const first = report();
  const events = [...find(".event")];
  const minutes = events.map(row => parseInt(row.querySelector(".minute").textContent, 10));
  check(minutes.every((minute, i) => !i || minute >= minutes[i - 1]), "Event times are chronological");
  check(events.at(-1).classList.contains("snitch_caught") &&
        events.at(-1).querySelector(".event-score").textContent === get("score").textContent,
        "Final event and scoreboard agree");
  check(find(".stat").length === 5 && find("#factors dd").length > 0, "Statistics and conditions are present");
  select("filter", "points");
  check(find(".event").length === events.filter(row => row.querySelector(".event-score")).length,
        "Scoring filter hides non-scoring plays");
  select("filter", "all");

  for (const width of [1280, 375]) {
    app.width = width;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const list = get("events");
    const bottom = node => node.getBoundingClientRect().bottom;
    check(app.contentDocument.documentElement.scrollWidth <= app.clientWidth,
          "No horizontal page overflow at " + width + "px");
    check(Math.abs(bottom(list.parentElement) - bottom(list)) < 2 &&
          Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop) < 2,
          "Highlights fill the card and follow the latest event at " + width + "px");
  }

  get("replay").click();
  check(!find(".event").length && get("phase").textContent.startsWith("Replay"), "Replay starts cleanly");
  get("skip").click();
  check(report() === first, "Replay preserves the complete report");
  for (let i = 0; i < 5; i++) {
    await play();
    if (find(".event").length || get("score").textContent !== "0 – 0") {
      throw new Error("Previous match leaked into rematch " + (i + 1));
    }
    get("skip").click();
    if (find(".snitch_caught").length !== 1) throw new Error("Unexpected rematch ending");
  }
  check(find(".player").length === 14 && find(".stat").length === 5, "Five rematches replace old reports");
  await checkPicker();
  results.textContent += "\nAll checks passed.";
  results.dataset.state = "passed";
}

app.addEventListener("load", () => {
  run().catch(error => {
    results.textContent += "\nFAIL " + error.message;
    results.dataset.state = "failed";
  });
}, { once: true });
app.src = "../web/";
