"use strict";

// Exercise the real page, worker and Python runtime without a test framework.
const app = document.querySelector("iframe");
const results = document.querySelector("#results");
const get = id => app.contentDocument.getElementById(id);
const find = selector => app.contentDocument.querySelectorAll(selector);

function hasBadge(image, path) {
  return !!image?.src && new URL(image.src).pathname.endsWith(path);
}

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
  return ["phase", "weather", "outcome", "score", "stats", "events", "factors"].map(id => get(id).textContent).join("\n");
}

async function play() {
  get("simulate").click();
  await waitFor(() => !get("playback").hidden, "match playback");
  get("pause").click();
}

async function navigate(page) {
  find('#main-nav a[href="#' + page + '"]')[0].click();
  await waitFor(() => !get(page + "-view").hidden, page + " navigation");
}

function setCupPrompts(enabled) {
  get("preferences").click();
  if (get("cup-prompts").checked !== enabled) get("cup-prompts").click();
  get("preferences-dialog").querySelector("button").click();
}

async function checkPreferences() {
  const win = app.contentWindow;
  const root = app.contentDocument.documentElement;
  const dialog = get("preferences-dialog");
  const button = get("preferences");
  const original = dialog.querySelector(":checked");
  const device = win.matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = original.value === "reduce" || device.matches;
  const transitionsOff = () => win.getComputedStyle(get("simulate")).transitionDuration === "0s";
  const spinner = app.contentDocument.createElement("li");
  spinner.dataset.state = "loading";
  const spinnerOff = () => win.getComputedStyle(spinner, "::before").animationName === "none";
  const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const width = app.width;
  const fixture = get("rosters").textContent;
  check(root.dataset.motion === (reduced ? "reduced" : "standard") && transitionsOff() === reduced,
        "Motion respects the device and any saved preference on startup");
  app.width = 320;
  await frame();
  button.focus();
  button.click();
  check(dialog.open && app.contentDocument.activeElement === original &&
        dialog.scrollWidth <= dialog.clientWidth && root.scrollWidth <= app.clientWidth,
        "Preferences fits a narrow phone and focuses the selected option");
  try {
    check(get("cup-prompts").checked && get("world-round").getAttribute("aria-haspopup") === "dialog",
          "Cup confirmations start enabled");
    const storage = Object.getOwnPropertyDescriptor(win, "localStorage");
    try {
      Object.defineProperty(win, "localStorage", { configurable: true, get() { throw new Error("Blocked"); } });
      get("cup-prompts").click();
      check(!get("preferences-warning").hidden && !get("finish-cup").hasAttribute("aria-haspopup") &&
            !get("world-round").hasAttribute("aria-haspopup") && original.checked,
            "Blocked storage still allows prompt changes without changing motion");
    } finally {
      Object.defineProperty(win, "localStorage", storage);
    }
    get("cup-prompts").click();
    check(get("preferences-warning").hidden && get("finish-cup").getAttribute("aria-haspopup") === "dialog",
          "Re-enabling confirmations restores dialog hints immediately");
    get("startup").querySelector("ol").append(spinner);
    check(spinnerOff() === reduced, "The startup indicator follows the same motion preference");
    dialog.querySelector('[value="reduce"]').click();
    check(root.dataset.motion === "reduced" && transitionsOff() && spinnerOff(),
          "Reducing motion immediately disables control transitions and startup animation");
    check(get("speed").value === "1" && get("rosters").textContent === fixture,
          "Changing motion preserves the fixture and playback speed");
  } finally {
    spinner.remove();
    original.click();
    dialog.querySelector("button").click();
    app.width = width;
    await frame();
  }
  check(!dialog.open && app.contentDocument.activeElement === button && transitionsOff() === reduced,
        "Done returns focus to Preferences and keeps the chosen motion setting");
}

// Replay one fixed report at every speed so random fixtures cannot mask differences.
function checkReplaySettings(events, advance, animations) {
  const options = get("preferences-dialog").querySelector("form").elements.motion;
  const original = options.value;
  const speed = get("speed").value;
  const expected = report();
  const deviceReduced = app.contentWindow.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let elapsed = 0, ticks = 0;
  try {
    for (const option of options) {
      option.click();
      const reduced = option.value === "reduce" || deviceReduced;
      check(app.contentDocument.documentElement.dataset.motion === (reduced ? "reduced" : "standard") &&
            (!reduced || !animations().length), "Replay respects the " + option.value + " motion setting immediately");
      // Finish at slow speed so switching to reduced motion must settle the final cue.
      for (const rate of [8, 4, 2, 1, 0.5]) {
        const label = rate + "× with " + option.value + " motion";
        const moving = !app.contentDocument.hidden && !reduced && rate <= 2;
        select("speed", String(rate));
        get("replay").click();
        const kickoff = get("match-update").textContent;
        for (const [index, play] of events.entries()) {
          const start = performance.now();
          advance(rate);
          elapsed += performance.now() - start;
          ticks++;
          const hasCue = play.type !== "weather_timeout";
          if (get("score").textContent !== play.score.join(" – ") ||
              find("#events .event").length !== index + 1 ||
              find("#exhibition-view .play-cue").length !== Number(hasCue) ||
              animations().length !== Number(moving && hasCue)) {
            throw new Error("Unexpected score, highlights or motion at " + label + ", play " + (index + 1));
          }
          const message = get("match-update").textContent;
          if (index < events.length - 1 && (rate <= 1 ? !message.includes("Minute " + play.minute) : message !== kickoff)) {
            throw new Error("Unexpected announcement at " + label + ", play " + (index + 1));
          }
        }
        check(get("playback").hidden && report() === expected && get("match-update").textContent.includes("Full time"),
              "Replay preserves every play and the final report at " + label);
      }
    }
    results.textContent += "\nBENCH " + ticks + " replay clock callbacks took " + Math.round(elapsed) + " ms";
  } finally {
    Array.from(options).find(option => option.value === original).click();
    select("speed", speed);
  }
}

function checkPlayFeedback() {
  const win = app.contentWindow;
  const announcement = () => get("match-update").textContent;
  const worker = win.Worker.prototype;
  const post = worker.postMessage;
  const timer = win.setTimeout;
  const home = get("home").textContent;
  const away = get("away").textContent;
  const score = get("score");
  const cue = side => get(side + "-badge").parentElement.querySelector(".play-cue")?.textContent;
  const animations = () => score.closest(".fixture").getAnimations({ subtree: true })
    .filter(animation => animation.effect.target.matches(".play-cue, .match-score span"));
  const moving = !app.contentDocument.hidden && app.contentDocument.documentElement.dataset.motion === "standard";
  const stats = { attacks: 1, goals: 0, saves: 0, penalties_awarded: 1, penalties_scored: 0 };
  const result = {
    team1: home, team2: away, team1_score: 10, team2_score: 160, snitch_catcher: away,
    team1_stats: { ...stats, goals: 1, saves: 1 }, team2_stats: { ...stats, penalties_scored: 1 },
    random_factors: [], duration: 6,
    events: [
      ["goal", home, 10, [10, 0]],
      ["save", home, 0, [10, 0]],
      ["penalty_scored", away, 10, [10, 10], { chaser: "Ivy" }],
      ["penalty_saved", home, 0, [10, 10], { keeper: "Sam" }],
      ["weather_timeout", null, 0, [10, 10], { duration: 1 }],
      ["snitch_caught", away, 150, [10, 160]],
    ].map(([type, team, points, score, details = {}], i) =>
      ({ type, team, points, score, details, minute: i + 1, description: type })),
  };

  // Supply a known recording and advance the real viewer one clock tick at a time.
  let tick, interval;
  try {
    worker.postMessage = function (message, ...args) {
      if (message.type === "simulate") this.onmessage({ data: { type: "result", result } });
      else post.call(this, message, ...args);
    };
    win.setTimeout = (fn, delay, ...args) => {
      if ([2000, 1000, 500, 250, 125].includes(delay)) {
        tick = fn;
        interval = delay;
      } else return timer.call(win, fn, delay, ...args);
    };
    const weather = get("weather");
    const pitch = weather.closest(".pitch");
    const sky = () => win.getComputedStyle(pitch).backgroundImage;
    for (const [name, asset] of Object.entries({
      Cloudy: "clouds", Sunny: "sun", Rainy: "rain", Windy: "wind", Foggy: "mist",
    })) {
      result.random_factors = ["Weather: " + name + " (all players skill +0)"];
      get("simulate").click();
      check(pitch.dataset.weather === name && !weather.hidden && weather.textContent.trim() === name &&
            weather.querySelector("path").getAttribute("d") && sky().includes("/weather/" + asset + ".svg") &&
            !sky().includes("stars.svg"), name + " shows the recorded sky, label and icon at kickoff");
      get("skip").click();
    }
    result.random_factors = ["Weather: Unknown (imported)"];
    get("simulate").click();
    check(weather.hidden && !pitch.hasAttribute("data-weather") && sky().includes("stars.svg"),
          "Unknown weather restores the ordinary pitch");
    get("skip").click();
    result.random_factors = [];
    get("simulate").click();
    check(weather.hidden && !weather.textContent.trim(), "A recording without weather leaves no old label");
    tick();
    check(cue("home") === "Goal +10" && score.firstElementChild.classList.contains("scored") &&
          animations().length === Number(moving), "A goal marks the scoring side and respects motion preferences");
    check(get("match-update").getAttribute("role") === "status" && !find(".pitch [aria-live], .pitch .match-outcome[role]").length &&
          announcement().includes("Minute 1") && announcement().includes(home + " scores!") &&
          announcement().includes(home + " 10, " + away + " 0"),
          "A single polite update combines the play and both teams' scores");
    tick();
    const saveUpdate = announcement();
    check(cue("home") === "Save" && !score.querySelector(".scored") && animations().length === Number(moving),
          "A save replaces the goal cue without stacking animations");
    select("speed", "4");
    check(!animations().length, "Changing speed settles the previous play immediately");
    tick();
    check(!cue("home") && cue("away") === "Penalty +10" && score.lastElementChild.classList.contains("scored") &&
          !animations().length, "A converted penalty marks the shooter without motion at 4×");
    select("speed", "8");
    tick();
    check(cue("away") === "Penalty save" && !score.querySelector(".scored") && !animations().length,
          "A saved penalty marks the defending team without motion at 8×");
    tick();
    check(!find(".play-cue").length, "A break clears the preceding play");
    check(saveUpdate.includes("makes a save") && announcement() === saveUpdate,
          "Fast playback avoids queuing commentary for each play");
    get("pause").click();
    check(announcement().startsWith("Paused") && announcement().includes(home + " 10, " + away + " 10"),
          "Pausing fast playback announces the current score");
    get("pause").click();
    select("speed", "1");
    tick();
    check(cue("away") === "Snitch +150" && score.textContent === "10 – 160" &&
          animations().length === Number(moving), "A natural finish credits the Snitch catcher");
    check(announcement().includes("Full time") && announcement().includes(away + " 160") &&
          announcement().includes(get("outcome").textContent), "Full time announces the result with the final score");
    checkReplaySettings(result.events, rate => {
      if (interval !== 1000 / rate) throw new Error("Wrong clock interval at " + rate + "×");
      interval = null;
      tick();
    }, animations);
    get("replay").click();
    check(!find(".play-cue, .scored").length && !animations().length, "Replay clears all final cues");
    select("filter", "saves");
    get("next").click();
    check(cue("home") === "Save" && score.textContent === "10 – 0" && !animations().length,
          "A filtered jump shows only the destination cue with the updated score");
    check(announcement().includes("Minute 2") && announcement().includes(home + " 10, " + away + " 0"),
          "A manual jump announces the destination play and any intervening score change");
    get("skip").click();
    check(cue("away") === "Snitch +150" && !animations().length, "Skip goes directly to a static final catch");
    result.snitch_catcher = null;
    result.team2_score = 10;
    result.events[5] = { type: "time_limit", minute: 6, score: [10, 10], description: "Time expired" };
    get("simulate").click();
    tick();
    get("skip").click();
    check(!find(".play-cue, .scored").length && !animations().length && get("outcome").textContent.includes("Time expired"),
          "Clock expiry clears the last play without displaying a catch");
  } finally {
    worker.postMessage = post;
    win.setTimeout = timer;
  }
}

async function checkStartupRecovery() {
  const worker = app.contentWindow.Worker.prototype;
  const post = worker.postMessage;
  let interrupted, retrying;
  try {
    worker.postMessage = function (request, ...args) {
      if (request.type === "init") {
        retrying = this;
      } else if (request.type === "simulate") {
        interrupted = this;
        this.onmessage({ data: { type: "error", phase: "match" } });
      } else {
        return post.call(this, request, ...args);
      }
    };
    get("simulate").click();
    check(get("match").hidden && !get("retry").hidden && get("retry").textContent === "Start new session" &&
          get("message").textContent.includes("exported"), "An interrupted match warns that restarting resets the session");
    get("retry").click();
    retrying.onerror(new Event("error"));
    check(get("worker").dataset.state === "failed" && get("python").dataset.state === "waiting" &&
          get("message").textContent.includes("could not load") && app.contentDocument.activeElement === get("retry"),
          "A worker load failure marks the first unfinished step and focuses Retry");
    get("retry").click();
    retrying.onmessage({ data: { type: "connected" } });
    check(get("worker").dataset.state === "done" && get("python").dataset.state === "loading" &&
          get("engine").dataset.state === "waiting" && get("retry").hidden,
          "Retry clears the previous failure before downloading Python");
    retrying.onmessage({ data: { type: "error", phase: "python" } });
    check(get("python").dataset.state === "failed" && get("message").textContent.includes("cdn.jsdelivr.net") &&
          get("retry").textContent === "Try again", "A failed Python download identifies the host and offers a retry");
    get("retry").click();
    retrying.onmessage({ data: { type: "connected" } });
    retrying.onmessage({ data: { type: "python", pythonVersion: "test" } });
    check(get("python").textContent === "Python test" && get("python").dataset.state === "done" &&
          get("engine").dataset.state === "loading", "Python reports its version before the engine is ready");
    retrying.onerror(new Event("error"));
    check(get("engine").dataset.state === "failed" && get("message").textContent.includes("stopped unexpectedly"),
          "A worker crash during engine setup identifies the current step");
    get("retry").click();
    retrying.onmessage({ data: { type: "connected" } });
    retrying.onmessage({ data: { type: "python", pythonVersion: "test" } });
    retrying.onmessage({ data: { type: "error", phase: "engine" } });
    check(get("engine").dataset.state === "failed" && get("python").dataset.state === "done" &&
          get("message").textContent.includes("engine or team data"), "Missing engine files have a separate startup error");
  } finally {
    worker.postMessage = post;
  }
  get("retry").click();
  await waitFor(() => !get("match").hidden, "a fresh session after retry");
  interrupted.onerror(new Event("error"));
  interrupted.onmessage({ data: { type: "error", phase: "match" } });
  check(get("startup").hidden && !get("match").hidden && get("retry").hidden,
        "A late failure from the interrupted worker cannot close the new session");
  check(["browser", "worker", "python", "engine"].every(id => get(id).dataset.state === "done") &&
        find(".player").length === 14 && !get("simulate").disabled && get("replay").hidden,
        "Retry starts a working session with two lineups and no stale recording");
}

// Send an invalid request through the real worker without changing the visible draft.
async function rejectRequest(button, type, fields) {
  const worker = app.contentWindow.Worker.prototype;
  const post = worker.postMessage;
  let sent = false;
  try {
    worker.postMessage = function (request, ...args) {
      if (request.type === type) {
        sent = true;
        request = { ...request, ...fields };
      }
      return post.call(this, request, ...args);
    };
    button.click();
  } finally {
    worker.postMessage = post;
  }
  if (!sent) throw new Error("Missing worker request for " + type);
  await waitFor(() => !get("cups-view").inert, "recovery after rejected " + type);
}

async function checkNavigation() {
  const win = app.contentWindow;
  const active = () => find('#main-nav [aria-current="page"]')[0].hash;
  const original = get("rosters").textContent;
  check(active() === "#exhibition" && get("teams-view").hidden, "Exhibition is the default landing screen");
  await navigate("teams");
  check(get("directory-kind").value === "mine" && !find("#directory li").length &&
        get("export-collection").disabled, "My Teams starts empty");
  select("directory-kind", "all");
  check(active() === "#teams" && get("exhibition-view").hidden && find("#directory li").length === 241 &&
        win.location.hash === "#teams", "Teams lists every country and house at its own URL");
  const search = get("directory-search");
  function query(value) {
    search.value = value;
    search.dispatchEvent(new Event("input"));
  }
  query(" can ");
  check(get("directory").firstElementChild.dataset.id === "country:CAN", "Directory ranks exact country codes first");
  select("directory-kind", "house");
  check(!get("directory-empty").hidden, "An empty search gives a recovery hint");
  query("");
  check(find("#directory li").length === 4, "Directory filters the four houses");
  win.history.back();
  await waitFor(() => !get("exhibition-view").hidden, "browser Back");
  check(active() === "#exhibition" && get("rosters").textContent === original, "Back restores the untouched fixture");
  win.history.forward();
  await waitFor(() => !get("teams-view").hidden, "browser Forward");
  check(active() === "#teams" && find("#directory li").length === 4, "Forward returns to the filtered directory");
  select("directory-kind", "all");
  await navigate("exhibition");

  select("speed", "0.5");
  get("simulate").click();
  await waitFor(() => !get("playback").hidden, "live match");
  await navigate("teams");
  check(get("phase").textContent.startsWith("Paused"), "Leaving an ongoing match pauses playback");
  const paused = report();
  await navigate("exhibition");
  check(report() === paused && get("speed").value === "0.5" && get("pause").textContent.includes("Resume"),
        "Returning preserves the paused match and speed until Resume");
  get("pause").click();
  check(get("phase").textContent.startsWith("Live"), "Resume continues the same match");
  get("skip").click();
  select("filter", "points");
  find('[aria-controls="conditions"]')[0].click();
  const finished = report();
  await navigate("teams");
  await navigate("exhibition");
  check(!get("conditions").hidden && get("filter").value === "points" && report() === finished &&
        !get("replay").disabled, "Navigation preserves the report tab, filter and replay");
  get("replay").click();
  await navigate("teams");
  await navigate("exhibition");
  check(get("phase").textContent.startsWith("Paused"), "Leaving a replay also pauses it");
  get("skip").click();
  select("speed", "1");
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

  const initialAway = get("away").textContent;
  const previous = report();
  get("change-home").click();
  check(get("picker").open && options.childElementCount === 241 &&
        find("#team-options button:disabled").length === 2,
        "Picker lists the full catalogue and prevents duplicate teams");
  check(options.scrollWidth <= options.clientWidth, "Picker fits a mobile viewport");
  filter("country");
  check(options.childElementCount === 237, "Country filter includes every territory");
  query("no-such-country");
  check(!options.querySelector("button") && options.textContent.includes("No teams") &&
        get("random-team").disabled, "An empty search explains how to recover and disables random selection");
  query(initialAway);
  check(options.firstElementChild.disabled && get("random-team").disabled === !options.querySelector("button:enabled"),
        "Random selection excludes the opponent and respects other matching teams");
  get("picker").querySelector("form button").click();
  check(!get("picker").open && report() === previous && !get("replay").hidden,
        "Cancelling selection keeps the report and replay");

  get("change-home").click();
  await rejectRequest(option("house:ravenclaw"), "select", { ids: [] });
  check(!get("selection-error").hidden && !get("change-home").disabled &&
        !get("replay").disabled && report() === previous,
        "A rejected team selection leaves the finished report playable and the picker available");

  get("change-home").click();
  filter("house");
  check(options.childElementCount === 4, "Reopening resets search and shows all four houses when filtered");
  query("RAVEN");
  option("house:ravenclaw").click();
  await selected();
  check(get("home").textContent === "Ravenclaw" && get("away").textContent === initialAway &&
        get("score").textContent === "vs" && !get("lineups").hidden && get("replay").hidden &&
        !find(".event, .stat, .condition").length, "Changing teams resets the finished match");
  if (initialAway === "Canada") {
    get("change-away").click();
    option("country:DNK").click();
    await selected();
  }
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
  find(".roster.home .edit-lineup")[0].click();
  const rating = find(".editor-rating")[0];
  check(get("lineup-editor").open && rating.scrollWidth <= rating.clientWidth,
        "Long team names leave room for the team rating in the mobile editor");
  get("cancel-lineup").click();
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

function change(input, value) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function setDraftSkills(base, seeker) {
  for (const input of find("#editor-players input[type=range]")) {
    change(input, input.getAttribute("aria-label") === "Seeker skill" ? seeker : base);
  }
}

async function checkLineups() {
  const editor = get("lineup-editor");
  const edit = side => find(".roster." + side + " .edit-lineup")[0].click();
  const names = () => [...find("#editor-players input[type=text]")].map(input => input.value);
  const skills = () => [...find("#editor-players input[type=range]")];
  const roster = side => find(".roster." + side)[0].textContent;
  const rating = () => get("draft-rating").textContent;
  async function generate(button) {
    get(button).click();
    await waitFor(() => !get("save-lineup").disabled, "the generated players");
    if (!get("editor-error").hidden) throw new Error(get("editor-error").textContent);
  }
  async function save() {
    get("save-lineup").click();
    await waitFor(() => !editor.open || !get("editor-error").hidden, "the saved lineup");
    if (editor.open) throw new Error(get("editor-error").textContent);
  }

  const away = roster("away");
  const home = roster("home");
  const buttons = find(".edit-lineup");
  check(buttons.length === 2 && [...buttons].every(button => button.closest(".roster") && button.getClientRects().length),
        "Only the two lineup cards show Edit lineup buttons");
  edit("away");
  check(editor.open && skills().length === 7 && editor.scrollWidth <= editor.clientWidth,
        "Mobile editor fits the viewport and includes seven skill sliders");
  const roles = ["Chaser 1", "Chaser 2", "Chaser 3", "Beater 1", "Beater 2", "Keeper", "Seeker"];
  check(get("editor-title").textContent === get("away").textContent &&
        names().every(name => name === "") &&
        [...find(".roster.away .player-name")].every((label, i) => label.textContent === roles[i]),
        "Generated players use their roles until the user supplies names");
  change(get("player-name-0"), "First player");
  await generate("random-skills");
  const draft = skills().map(input => input.value).join();
  const values = skills().map(input => input.valueAsNumber);
  check(Number(rating()) === values.reduce((a, b) => a + b) + 3 * values[6],
        "Random skills recalculate the draft rating");
  get("clear-names").click();
  check(names().every(name => !name) && skills().map(input => input.value).join() === draft,
        "Clear names removes draft names and leaves skills unchanged");
  get("reset-lineup").click();
  check(skills().every((input, i) => input.value === find(".roster.away .rating")[i].textContent) &&
        find(".roster.away .team-rating")[0].textContent === "Rating " + rating(),
        "Reset restores the original skills and rating");
  get("cancel-lineup").click();
  check(roster("away") === away && !editor.open, "Cancelled drafts leave the roster unchanged");

  edit("home");
  const customName = "Jo <West> O’Neill";
  change(get("player-name-0"), customName);
  await rejectRequest(get("save-lineup"), "save-lineup", { lineup: {} });
  check(editor.open && !get("editor-error").hidden && !get("save-lineup").disabled &&
        names()[0] === customName && roster("home") === home,
        "A rejected lineup save keeps the draft editable and the original roster intact");
  await generate("random-skills");
  check(names()[0] === customName, "Random skills preserve draft names");
  setDraftSkills(1, 1);
  check(rating() === "10", "Minimum skills give a rating of 10");
  change(skills()[6], 2);
  check(rating() === "14", "Each Seeker skill point adds four to the live rating");
  change(skills()[0], 2);
  check(rating() === "15", "Each Chaser skill point adds one to the live rating");
  setDraftSkills(10, 10);
  check(rating() === "100", "Maximum skills give a rating of 100");
  await save();
  check(roster("home") !== home && roster("home").includes(customName) &&
        find(".roster.home .team-rating")[0].textContent === "Rating 100" && roster("away") === away,
        "Saving displays literal player names and changes only the edited side");
  const saved = roster("home");
  await play();
  find('[aria-controls="lineups"]')[0].click();
  check([...find(".edit-lineup")].every(button => !button.getClientRects().length), "Live lineups cannot be edited");
  get("skip").click();
  const finished = report();
  edit("home");
  get("clear-names").click();
  change(skills()[0], 1);
  get("reset-lineup").click();
  check(names()[0] === customName && skills()[0].value === "10",
        "Reset restores saved names and skills after clearing and editing");
  await save();
  check(!get("replay").hidden && report() === finished && roster("home") === saved,
        "Saving an unchanged lineup preserves the report");
  get("replay").click();
  get("skip").click();
  check(report() === finished, "A match with edited players replays exactly");
  find('[aria-controls="lineups"]')[0].click();
  edit("away");
  check(editor.open && get("editor-title").textContent === get("away").textContent,
        "The away lineup can be edited from Lineups at full time");
  change(get("player-name-6"), "New Seeker");
  await save();
  check(get("replay").hidden && !find(".event").length && get("score").textContent === "vs" &&
        roster("away").includes("New Seeker") && roster("home") === saved,
        "Saving a new lineup at full time clears the old replay and keeps the opponent");
  edit("home");
  change(get("player-name-0"), "   ");
  await save();
  check(find(".roster.home .player-name")[0].textContent === "Chaser 1" &&
        find(".roster.home .rating")[0].textContent === "10",
        "Clearing a custom name restores the role and preserves the skill");
}

function chooseFile(input, file) {
  const win = app.contentWindow;
  const transfer = new win.DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new win.Event("change"));
}

async function checkTeamFiles() {
  const win = app.contentWindow;
  const dialog = get("team-files");
  async function preview(data) {
    if (!dialog.open) get("import-teams").click();
    chooseFile(get("team-file"), new win.File([JSON.stringify(data)], "teams.json", { type: "application/json" }));
    await waitFor(() => !get("team-file").disabled, "the team file preview");
  }
  async function confirmImport() {
    get("confirm-file").click();
    await waitFor(() => !dialog.open || !get("file-error").hidden, "the import result");
    if (dialog.open) throw new Error(get("file-error").textContent);
  }
  async function download(name) {
    // Read the real download blob without writing files on the test user's machine.
    const anchor = win.HTMLAnchorElement.prototype;
    const click = anchor.click;
    let response, savedName;
    try {
      anchor.click = function () { savedName = this.download; response = win.fetch(this.href); };
      get("confirm-file").click();
    } finally {
      anchor.click = click;
    }
    check(savedName === name, "Download uses the chosen name " + name);
    return (await response).json();
  }
  const editHome = () => find(".roster.home .edit-lineup")[0].click();
  editHome();
  const original = get("home-badge").src;
  get("change-badge").click();
  let uploaded = false;
  get("badge-file").addEventListener("click", event => {
    event.preventDefault();
    uploaded = true;
  }, { once: true });
  get("upload-badge").click();
  check(uploaded && !get("badge-picker").open && get("lineup-editor").open,
        "Upload image opens the local file chooser and keeps the editor open");
  chooseFile(get("badge-file"), new win.File(["bad"], "broken.png", { type: "image/png" }));
  await waitFor(() => !get("save-lineup").disabled, "the invalid badge");
  check(!get("badge-error").hidden && get("editor-badge").src === original, "Invalid images preserve the draft badge");
  const canvas = document.createElement("canvas");
  canvas.getContext("2d").fillRect(0, 0, canvas.width, canvas.height);
  const png = await new Promise(resolve => canvas.toBlob(resolve));
  chooseFile(get("badge-file"), new win.File([png], "badge.png", { type: "image/png" }));
  await waitFor(() => !get("save-lineup").disabled, "the badge preview");
  check(get("editor-badge").src.startsWith("data:image/png;base64,") && get("home-badge").src === original,
        "Badge preview stays in the editor until saved");
  get("player-name-0").value = "Zoë";
  get("save-lineup").click();
  await waitFor(() => !get("lineup-editor").open, "the saved badge");
  // Exercise both save paths without opening a native dialog or writing to disk.
  const picker = win.showSaveFilePicker;
  let pair, single;
  try {
    win.showSaveFilePicker = undefined;
    get("export-teams").click();
    check(dialog.open && dialog.scrollWidth <= dialog.clientWidth && get("confirm-file").textContent === "Download JSON",
          "Download fallback fits a phone screen");
    const name = get("export-name");
    name.value = "teams/invalid";
    get("confirm-file").click();
    check(!get("file-error").hidden && dialog.open, "A folder path is rejected as a file name");
    name.value = "My match";
    pair = await download("My match.json");
    get("export-teams").click();
    find("#file-teams input")[1].click();
    name.value = "Home.json";
    single = await download("Home.json");

    win.showSaveFilePicker = async () => { throw new win.DOMException("Cancelled", "AbortError"); };
    get("export-teams").click();
    find("#file-teams input")[0].click();
    name.value = "Away team";
    const save = get("confirm-file");
    save.click();
    await waitFor(() => !save.disabled, "the cancelled Save As dialog");
    check(dialog.open && get("file-error").hidden && name.value === "Away team" && !find("#file-teams input")[0].checked,
          "Cancelling Save As keeps the export choices");
    win.showSaveFilePicker = async () => ({ createWritable: async () => { throw new Error("Read only"); } });
    save.click();
    await waitFor(() => !save.disabled, "the failed save");
    check(dialog.open && !get("file-error").hidden, "A failed save can be retried");
    let suggested, written, closed;
    win.showSaveFilePicker = async options => {
      suggested = options.suggestedName;
      return { createWritable: async () => ({
        write: async blob => { written = JSON.parse(await blob.text()); },
        close: async () => { closed = true; },
      }) };
    };
    save.click();
    await waitFor(() => !save.disabled, "the completed save");
    check(!dialog.open && closed && suggested === "Away team.json" &&
          JSON.stringify(written) === JSON.stringify([pair[1]]), "Save As writes only the selected team and closes the file");
  } finally {
    if (picker) win.showSaveFilePicker = picker;
    else delete win.showSaveFilePicker;
  }
  check(pair.length === 2 && pair[0].badge === get("home-badge").src && !pair[1].badge &&
        pair[0].players[0].name === "Zoë" && !("catalogueId" in pair[0]),
        "Export includes both lineups and embeds only custom badge images");
  check(single.length === 1 && single[0].name === pair[0].name, "Export can save just one team");
  editHome();
  get("change-badge").click();
  get("restore-badge").click();
  get("save-lineup").click();
  await waitFor(() => !get("lineup-editor").open, "the default badge");
  check(get("home-badge").src === original, "Use default restores the original team artwork");

  await play();
  get("skip").click();
  find('[aria-controls="lineups"]')[0].click();
  const previous = report();
  await preview([{ ...single[0], badge: "https://example.invalid/badge.png" }]);
  check(!get("file-error").hidden && get("confirm-file").disabled, "External badge URLs are rejected");
  const invalid = structuredClone(pair);
  invalid[1].players[6].skill = 0;
  await preview(invalid);
  get("confirm-file").click();
  await waitFor(() => !get("file-error").hidden, "the rejected lineup");
  check(report() === previous && !get("replay").hidden && get("home-badge").src === original,
        "Rejected imports preserve the match, replay and badges");
  await preview(pair);
  check(!get("confirm-file").disabled && dialog.scrollWidth <= dialog.clientWidth, "Import preview fits a phone screen");
  const checks = () => find("#file-teams input");
  check(find("#file-teams input:checked").length === 2 && get("file-summary").textContent === "2 of 2 selected",
        "Import selects every team in a new file by default");
  get("toggle-file-teams").click();
  check(!find("#file-teams input:checked").length && get("confirm-file").disabled &&
        get("file-side-label").hidden, "Clearing all teams prevents an empty import");
  checks()[1].click();
  check(!get("file-side-label").hidden && get("file-side").value === "away" &&
        !get("confirm-file").disabled, "Selecting only the current away team defaults to the correct side");
  get("toggle-file-teams").click();
  check(find("#file-teams input:checked").length === 2 && get("file-side-label").hidden,
        "Select all restores the pair and hides the single-team side choice");
  get("toggle-file-teams").click();
  checks()[1].click();
  checks()[0].click();
  await confirmImport();
  await get("home-badge").decode();
  check(get("home").textContent === pair[0].name && get("away").textContent === pair[1].name,
        "Selecting teams in reverse order still imports the matchup in file order");
  check(get("replay").hidden && get("home-badge").naturalWidth === 192 && get("home").textContent === pair[0].name,
        "Reimporting a pair restores the custom image and clears the old replay");

  single[0].name = "Oslo <Owls>";
  const skipped = { ...pair[1], name: "Skipped club" };
  await preview([skipped, single[0]]);
  checks()[0].click();
  check(get("file-summary").textContent === "1 of 2 selected" && !get("file-side-label").hidden,
        "The preview follows the checked subset of the file");
  select("file-side", "away");
  await confirmImport();
  check(get("home").textContent === pair[0].name && get("away").textContent === single[0].name &&
        get("away-badge").src.startsWith("data:image/png;") && find(".roster.away .player-name")[0].textContent.includes("Zoë"),
        "A single imported team replaces only the selected side");
  await play();
  get("skip").click();
  check(find("#stats .away")[0].textContent === single[0].name, "The engine plays the imported team");
  get("change-away").click();
  check(find('#team-options [data-id^="custom:"] img')[0].src.startsWith("data:image/png;"),
        "The picker retains the custom team badge");
  get("picker").close();

  const home = { ...pair[1], name: "Northern Lights" };
  const away = single[0];
  home.players.find(p => p.role === "Seeker").name = "Nora";
  away.players.find(p => p.role === "Seeker").name = "Mia <Sky>";
  away.players.reverse();
  for (const player of away.players) player.skill = player.role === "Seeker" ? 8 : 5;
  await preview([skipped, home, away]);
  get("toggle-file-teams").click();
  checks()[2].click();
  checks()[1].click();
  await confirmImport();
  check(get("home").textContent === home.name && get("away").textContent === away.name &&
        get("away-badge").src.startsWith("data:image/png;"),
        "Exhibition uses selected teams in file order with the matching badges");
  check(find(".roster.away .team-rating")[0].textContent === "Rating 62",
        "Imported teams weight the Seeker by role regardless of player order");
  find(".roster.away .edit-lineup")[0].click();
  change(find('#editor-players [aria-label="Seeker skill"]')[0], 9);
  check(get("draft-rating").textContent === "66", "The editor weights a reordered Seeker live");
  get("cancel-lineup").click();
  await checkCustomPlayback(home, away);
  await checkOwnership(preview, confirmImport);
}

function typeTeamName(value) {
  get("new-team-name").value = value;
  get("new-team-name").dispatchEvent(new Event("input"));
}

async function checkOwnership(preview, confirmImport) {
  const editor = get("lineup-editor");
  const editAway = () => find(".roster.away .edit-lineup")[0].click();
  const waitSave = () => waitFor(() => !editor.open, "the shared team save");
  const option = id => find('#team-options [data-id="' + id + '"]')[0];
  const directory = id => find('#directory [data-id="' + id + '"] button')[0];
  async function pickCountry(id) {
    get("change-away").click();
    find('#team-filters [data-kind="country"]')[0].click();
    const choice = id ? option(id) : find("#team-options button:enabled")[0];
    choice.click();
    await waitFor(() => !get("simulate").disabled, "the temporary away team");
    return choice.dataset.id;
  }
  const id = await pickCountry();
  const flag = get("away-badge").src;
  editAway();
  get("player-name-0").value = "One match only";
  get("change-badge").click();
  find('#badge-options [data-id="house:ravenclaw"]')[0].click();
  get("save-lineup").click();
  await waitSave();
  check(hasBadge(get("away-badge"), "/houses/ravenclaw.svg"),
        "A temporary team can use a different badge for the current matchup");
  await pickCountry();
  await pickCountry(id);
  check(get("away-badge").src === flag, "Reselecting a temporary country restores its own flag");
  check(!find(".roster.away")[0].textContent.includes("One match only"),
        "Switching away discards a temporary lineup");
  editAway();
  get("player-name-0").value = "Shared player";
  get("save-team").click();
  await waitSave();
  get("change-away").click();
  find('#team-filters [data-kind="country"]')[0].click();
  check(!option(id), "A saved country disappears from Countries");
  find('#team-filters [data-kind="mine"]')[0].click();
  check(option(id).disabled && option(id).getAttribute("aria-current") === "true",
        "My Teams contains the same selected team");
  get("picker").close();
  await navigate("teams");
  select("directory-kind", "mine");
  const search = get("directory-search");
  const countryName = get("away").textContent;
  change(search, countryName);
  directory(id).click();
  check(get("player-name-0").value === "Shared player" && get("editor-note").textContent.includes("Exhibition"),
        "The Teams editor opens the exhibition roster and warns about shared edits");
  get("player-name-0").value = "Changed in Teams";
  get("save-lineup").click();
  await waitSave();
  check(search.value === countryName && app.contentDocument.activeElement === directory(id),
        "Editing a saved lineup preserves the search and focuses the updated team");
  change(search, "");
  await navigate("exhibition");
  check(find(".roster.away")[0].textContent.includes("Changed in Teams"), "Teams edits update the current exhibition");
  editAway();
  check(get("save-team").hidden && get("editor-note").textContent.includes("My Teams"),
        "A saved team cannot fork into a match-only roster");
  get("player-name-0").value = "Changed in match";
  get("save-lineup").click();
  await waitSave();
  await play();
  await navigate("teams");
  check(directory(id).disabled && find("#directory button:disabled").length === 2, "Both active teams stay locked during a pause");
  get("export-collection").click();
  const exported = Array.from(find("#file-teams strong"), label => label.textContent);
  check(exported.length === find("#directory li").length - 2 &&
        !exported.includes(get("away").textContent) && !exported.includes(get("home").textContent),
        "Collection export omits both participants during playback");
  get("cancel-file").click();
  get("import-collection").click();
  const players = ["Chaser", "Chaser", "Chaser", "Beater", "Beater", "Keeper", "Seeker"]
    .map((role, i) => ({ role, skill: 7, name: "Player " + i }));
  const replacement = { name: get("away").textContent.toLowerCase(), players };
  await preview([replacement, { name: "Visiting Flyers", players, badge: "country:CAN" }]);
  check(get("confirm-file").disabled && !get("file-error").hidden, "A locked team cannot be overwritten by import");
  find("#file-teams input")[0].click();
  check(!get("confirm-file").disabled && get("file-error").hidden && get("file-conflict-label").hidden,
        "Unchecking a locked team clears its warning and matching-name controls");
  await confirmImport();
  const visitor = Array.from(find("#directory button")).find(button => button.textContent.includes("Visiting Flyers"));
  check(hasBadge(visitor?.querySelector("img"), "/flags/CAN.svg") && directory(id).disabled,
        "An unrelated selection imports during playback and leaves the participants locked");
  get("new-team").click();
  await waitFor(() => editor.open, "a new custom team");
  typeTeamName(" " + get("home").textContent.toLowerCase() + " ");
  check(get("save-team").disabled && get("editor-note").textContent.includes("playing"),
        "Create team cannot bypass a locked participant by typing its name");
  typeTeamName("Moon Flyers");
  get("save-team").click();
  await waitSave();
  check(get("directory").textContent.includes("Moon Flyers") && directory(id).disabled,
        "Creating a different team leaves the running fixture locked");
  await navigate("exhibition");
  check(get("phase").textContent.startsWith("Paused"), "Unrelated collection changes preserve playback");
  get("skip").click();
  get("replay").click();
  await navigate("teams");
  check(directory(id).disabled && find("#directory button:disabled").length === 2,
        "Both participants lock again during replay");
  await navigate("exhibition");
  get("skip").click();
  await navigate("teams");
  directory(id).click();
  check(get("player-name-0").value === "Changed in match", "The shared editor unlocks with the exhibition changes at full time");
  get("cancel-lineup").click();
  get("export-collection").click();
  check(find("#file-teams input:checked").length === find("#directory li").length &&
        find("#file-teams input").length > 2, "Collection export selects all saved teams by default");
  get("cancel-file").click();
  get("import-collection").click();
  await preview([{ name: "Visiting Flyers", players }, replacement, { name: "Excluded Flyers", players }]);
  find("#file-teams input")[0].click();
  find("#file-teams input")[2].click();
  check(!get("file-conflict-label").hidden && get("file-conflict").value === "keep",
        "Matching names prompt before replacing an existing shared roster");
  select("file-conflict", "replace");
  await confirmImport();
  check(app.contentDocument.activeElement === directory(id),
        "Replacing an exhibition participant from Teams focuses its updated card");
  check(find(".roster.away")[0].textContent.includes("Player 0") && get("replay").hidden,
        "Confirmed collection replacement updates the same side and clears the obsolete replay");
  check(!get("directory").textContent.includes("Excluded Flyers") &&
        Array.from(find("#directory button")).some(button => button.textContent.includes("Visiting Flyers") &&
          hasBadge(button.querySelector("img"), "/flags/CAN.svg")),
        "Replace existing leaves unchecked saved and new teams untouched");

  select("directory-kind", "country");
  const country = find("#directory li")[0].dataset.id;
  directory(country).click();
  await waitFor(() => editor.open, "a country draft");
  get("save-team").click();
  await waitSave();
  check(get("directory-kind").value === "mine" && directory(country),
        "Creating a country from the directory shows it in My Teams");

  select("directory-kind", "house");
  const house = find("#directory li")[0];
  const houseName = house.querySelector("button > span:last-child").firstChild.textContent;
  get("new-team").click();
  await waitFor(() => editor.open, "the new team draft");
  typeTeamName(houseName.toLowerCase());
  check(get("editor-badge").src === house.querySelector("img").src,
        "Typing an unused house name automatically previews its original badge");
  get("save-team").click();
  check(!get("replace-team").open, "An unused catalogue name needs no replacement confirmation");
  await waitSave();
  check(directory(house.dataset.id), "Create team can adopt an unused catalogue name directly");

  select("directory-kind", "all");
  const total = find("#directory li").length;
  const builtins = Array.from(find('#directory li:not([data-id^="custom:"]) button > span:last-child'),
    label => ({ name: label.firstChild.textContent, players }));
  get("import-collection").click();
  await preview(builtins);
  check(find("#file-teams input:checked").length === 241, "A full catalogue file starts with every team selected");
  await confirmImport();
  check(builtins.length === 241 && get("directory-kind").value === "mine" &&
        find("#directory li").length === total && !get("new-team").disabled,
        "My Teams can hold every country and house and still accept custom clubs");
  await navigate("exhibition");
  get("change-home").click();
  for (const kind of ["country", "house", "mine"]) {
    find('#team-filters [data-kind="' + kind + '"]')[0].click();
    check(find("#team-options button").length === (kind === "mine" ? total : 0) &&
          get("random-team").disabled === (kind !== "mine"),
          "With every team saved, the picker offers the correct choices for " + kind);
  }
  get("picker").close();
  await checkBadgeChoices(preview, confirmImport);
}

async function checkBadgeChoices(preview, confirmImport) {
  const win = app.contentWindow;
  const draft = get("editor-badge");
  const name = get("home").textContent;
  const original = get("home-badge").src;
  const originalRoster = get("rosters").textContent;
  const house = "house:ravenclaw";
  const choose = id => find('#badge-options [data-id="' + id + '"]')[0].click();
  await navigate("teams");
  const total = find("#directory li").length;
  get("new-team").click();
  await waitFor(() => get("lineup-editor").open, "a replacement draft");
  typeTeamName(" " + name.toUpperCase() + " ");
  check(original.startsWith("data:image/png;") && draft.src === original &&
        get("editor-note").textContent.includes("My Teams and Exhibition"),
        "An existing name inherits its uploaded image and warns about both affected views");
  typeTeamName("Silver Stars");
  check(hasBadge(draft, "/neutral.svg"), "A new club starts with a neutral badge");
  typeTeamName(name);
  get("change-badge").click();
  check(find("#badge-options button").length === 241 &&
        get("badge-picker").scrollWidth <= get("badge-picker").clientWidth,
        "All original badges are available on mobile even after saving every built-in team");
  find('#badge-filters [data-kind="house"]')[0].click();
  check(find("#badge-options button").length === 4, "Badge picker filters the four houses");
  choose(house);
  typeTeamName(name.toLowerCase());
  check(hasBadge(draft, "/houses/ravenclaw.svg") && get("home-badge").src === original,
        "An explicit badge survives name edits and stays in the draft");
  get("player-name-0").value = "Replacement player";
  get("save-team").click();
  check(get("replace-team").open && get("replace-note").textContent.includes(name),
        "Saving under the same name requests explicit confirmation");
  get("cancel-replace").click();
  check(get("lineup-editor").open && get("player-name-0").value === "Replacement player" &&
        get("rosters").textContent === originalRoster && get("home-badge").src === original,
        "Going back preserves the draft and leaves the original team untouched");
  get("save-team").click();
  get("confirm-replace").click();
  await waitFor(() => !get("lineup-editor").open, "the confirmed replacement");
  check(find("#directory li").length === total && get("home").textContent === name &&
        hasBadge(get("home-badge"), "/houses/ravenclaw.svg") &&
        find(".roster.home")[0].textContent.includes("Replacement player"),
        "Confirmed replacement updates the shared team and creates no duplicate");

  get("new-team").click();
  await waitFor(() => get("lineup-editor").open, "another club");
  typeTeamName(name);
  check(hasBadge(draft, "/houses/ravenclaw.svg"), "A matching name inherits a previously chosen house emblem");
  typeTeamName("Silver Stars");
  get("change-badge").click();
  find('#badge-filters [data-kind="country"]')[0].click();
  const search = get("badge-search");
  search.value = "DNK";
  search.dispatchEvent(new Event("input"));
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  check(hasBadge(draft, "/flags/DNK.svg"), "A country badge can be selected by code for a custom club");
  get("change-badge").click();
  get("restore-badge").click();
  check(hasBadge(draft, "/neutral.svg"), "Use default restores the name's original shield");
  get("change-badge").click();
  choose(house);
  get("save-team").click();
  await waitFor(() => !get("lineup-editor").open, "the second team sharing an emblem");
  const picker = win.showSaveFilePicker;
  let saved;
  try {
    win.showSaveFilePicker = async () => ({ createWritable: async () => ({
      write: async blob => { saved = JSON.parse(await blob.text()); }, close: async () => {},
    }) });
    get("export-collection").click();
    get("confirm-file").click();
    await waitFor(() => !get("team-files").open, "the badge export");
  } finally {
    if (picker) win.showSaveFilePicker = picker;
    else delete win.showSaveFilePicker;
  }
  const clubs = saved.filter(team => [name, "Silver Stars"].includes(team.name));
  check(clubs.length === 2 && clubs.every(team => team.badge === house),
        "Different teams can export the same bundled emblem by ID");
  get("import-collection").click();
  await preview([{ ...clubs[0], badge: "country:ZZZ" }]);
  check(!get("file-error").hidden && get("confirm-file").disabled, "Unknown badge IDs are rejected");
  await preview([{ ...clubs[0], name: "Returning club" }]);
  await confirmImport();
  const restored = Array.from(find("#directory button")).find(button => button.textContent.includes("Returning club"));
  check(hasBadge(restored.querySelector("img"), "/houses/ravenclaw.svg"),
        "Team files restore a bundled badge independently of the team name");
  await checkTeamManagement();
}

async function checkTeamManagement() {
  const card = name => Array.from(find("#directory button"))
    .find(button => button.lastElementChild.firstChild.textContent === name);
  async function waitSave() {
    await waitFor(() => !get("lineup-editor").open || !get("editor-error").hidden, "the team update");
    if (get("lineup-editor").open) throw new Error(get("editor-error").textContent);
  }
  const rename = name => {
    get("rename-team").click();
    typeTeamName(name);
  };
  const home = get("home").textContent;
  const away = get("away").textContent;
  const awayId = card(away).parentElement.dataset.id;
  const flag = get("away-badge").src;
  const lineup = find(".roster.away .players")[0].textContent;
  await navigate("exhibition");
  await play();
  await navigate("teams");
  check(card(home).disabled && card(away).disabled, "Neither participant can be renamed or removed during playback");
  const third = card("Returning club");
  const thirdId = third.parentElement.dataset.id;
  third.click();
  rename("Winter Flyers");
  get("save-lineup").click();
  await waitSave();
  check(card("Winter Flyers").parentElement.dataset.id === thirdId && !card("Returning club") &&
        get("phase").textContent.startsWith("Paused"), "Renaming another club preserves its ID and the paused match");
  await navigate("exhibition");
  get("skip").click();
  const finished = report();
  await navigate("teams");
  card("Winter Flyers").click();
  get("remove-team").click();
  check(get("replacement-label").hidden && !get("confirm-remove").disabled,
        "An unrelated team needs no exhibition replacement");
  get("confirm-remove").click();
  await waitSave();
  check(!card("Winter Flyers") && report() === finished && !get("replay").hidden,
        "Removing an unrelated club keeps the recording available");

  card(away).click();
  rename(" " + home.toUpperCase() + " ");
  get("save-lineup").click();
  check(get("lineup-editor").open && get("editor-note").textContent.includes("already has") &&
        report() === finished, "A rename cannot merge two existing rosters");
  get("reset-lineup").click();
  check(get("editor-title").textContent === away && get("new-team-name").hidden,
        "Reset restores the original team name");
  rename("Sky Riders");
  check(get("editor-note").textContent.includes("Countries") && get("editor-note").textContent.includes("replay"),
        "Rename explains the released country and report change");
  get("save-lineup").click();
  await waitSave();
  check(get("away").textContent === "Sky Riders" && get("away-badge").src === flag &&
        find(".roster.away .players")[0].textContent === lineup && get("replay").hidden &&
        card("Sky Riders") === app.contentDocument.activeElement, "Renaming preserves players and artwork and updates the fixture");
  select("directory-kind", "country");
  check(card(away)?.parentElement.dataset.id === awayId && card(away).querySelector("img").src === flag,
        "A released country returns with its original flag");
  select("directory-kind", "mine");
  const clubId = card("Sky Riders").parentElement.dataset.id;
  await navigate("exhibition");
  find(".roster.home .edit-lineup")[0].click();
  get("remove-team").click();
  const choices = Array.from(get("replacement-team").options, option => option.textContent);
  check(get("remove-dialog").open && get("confirm-remove").disabled && !choices.includes(home) &&
        !choices.includes("Sky Riders") && get("remove-dialog").scrollWidth <= get("remove-dialog").clientWidth,
        "Removing a selected club requires a different team and fits a phone screen");
  get("cancel-remove").click();
  check(get("lineup-editor").open && get("home").textContent === home, "Going back keeps the club and its draft");
  get("remove-team").click();
  select("replacement-team", awayId);
  get("confirm-remove").click();
  await waitSave();
  check(get("home").textContent === away && get("home-badge").src === flag &&
        find(".roster.away .players")[0].textContent === lineup,
        "A chosen replacement takes the removed club's side and preserves the opponent");
  find(".roster.home .edit-lineup")[0].click();
  check(get("rename-team").hidden && get("remove-team").hidden, "Temporary teams have no saved-team actions");
  get("cancel-lineup").click();
  await navigate("teams");
  check(!card(home) && card("Sky Riders").parentElement.dataset.id === clubId,
        "A removed custom club disappears from My Teams");
  card("Ravenclaw").click();
  get("remove-team").click();
  get("confirm-remove").click();
  await waitSave();
  card("Sky Riders").click();
  rename("ravenclaw");
  get("save-lineup").click();
  await waitSave();
  check(get("away").textContent === "Ravenclaw" && card("Ravenclaw") && !card("Sky Riders") &&
        get("away-badge").src === flag, "A club can adopt a released house name and keep its badge");
  card("Ravenclaw").click();
  get("remove-team").click();
  check(get("replacement-label").hidden && get("remove-note").textContent.includes("fresh temporary"),
        "Removing a selected house explains the temporary lineup");
  get("confirm-remove").click();
  await waitSave();
  select("directory-kind", "house");
  check(card("Ravenclaw") && get("away").textContent === "Ravenclaw" &&
        hasBadge(get("away-badge"), "/houses/ravenclaw.svg") &&
        find(".roster.away .player-name")[0].textContent === "Chaser 1",
        "The original house badge and a fresh role lineup replace the removed saved team");
  await navigate("exhibition");
  await play();
  get("skip").click();
  check(!get("replay").hidden && find("#stats .away")[0].textContent === "Ravenclaw",
        "The updated fixture still plays through full time");
}

async function checkCustomPlayback(home, away) {
  const fixture = () => [get("home").textContent, get("away").textContent, get("home-badge").src,
    get("away-badge").src, get("rosters").textContent].join("\n");
  const locked = () => [...find(".change-team, .edit-lineup, .file-actions button, #simulate, #shuffle, #replay")]
    .every(button => button.disabled);
  const tab = id => find('[aria-controls="' + id + '"]')[0].click();
  const original = fixture();
  check(hasBadge(get("home-badge"), "/assets/neutral.svg") && get("away-badge").src.startsWith("data:image/png;"),
        "Two custom teams can use different badge sources");
  await navigate("teams");
  select("directory-kind", "mine");
  check(find("#directory li").length === 4 && !get("directory").textContent.includes("Skipped club") &&
        get("directory").textContent.includes(away.name) &&
        find('#directory img[src^="data:image/png;"]').length === 2 &&
        app.contentDocument.documentElement.scrollWidth <= app.clientWidth,
        "The mobile directory shows imported names and custom badges");
  await navigate("exhibition");

  // Count requests instead of assuming that two random results must differ.
  const worker = app.contentWindow.Worker.prototype;
  const post = worker.postMessage;
  let simulations = 0;
  worker.postMessage = function (message, ...args) {
    if (message.type === "simulate") simulations++;
    return post.call(this, message, ...args);
  };
  try {
    await play();
    check(locked() && fixture() === original && !find(".event").length && get("score").textContent === "0 – 0",
          "Paused playback locks setup and starts with the imported fixture and no spoilers");
    tab("lineups");
    check(!get("lineups").hidden && !get("import-teams").getClientRects().length &&
          get("rosters").textContent.includes("Mia <Sky>"), "Live lineups preserve imported player names as text");
    tab("conditions");
    check([home, away].every(team => get("factors").textContent.includes(team.name)),
          "Match conditions refer to both imported teams");
    tab("overview");
    select("filter", "points");
    get("next").click();
    check(find(".event-score").length === 1 && find(".event-score")[0].textContent === get("score").textContent,
          "Filtered stepping shows the first scoring play for the custom fixture");
    if (!get("playback").hidden) get("skip").click();
    select("filter", "all");
    const last = find(".snitch_caught")[0];
    const catcher = last.querySelector(".event-score.home") ? home : away;
    const seeker = catcher.players.find(player => player.role === "Seeker").name;
    check(last.textContent.includes(catcher.name) && last.textContent.includes(seeker) &&
          get("outcome").textContent.includes(seeker) && last.querySelector(".event-score").textContent === get("score").textContent,
          "The final highlight and result credit the correct named Seeker even with reordered players");
    check(find("#stats .home")[0].textContent === home.name && find("#stats .away")[0].textContent === away.name &&
          !get("export-teams").disabled && !get("replay").disabled, "Full time restores controls and keeps both custom sides");
    const finished = report();
    get("replay").click();
    check(locked() && fixture() === original && !find(".event").length, "Replay locks the same fixture and resets the feed");
    get("skip").click();
    check(simulations === 1 && report() === finished && fixture() === original,
          "Custom replay reproduces every highlight, score and condition without a new simulation");
    await play();
    check(simulations === 2 && !find(".event").length && get("score").textContent === "0 – 0",
          "Rematch requests a fresh simulation and clears the previous playback");
    get("skip").click();
    check(fixture() === original && find(".snitch_caught").length === 1, "Rematch retains base skills, names and badges");
  } finally {
    worker.postMessage = post;
  }

  get("shuffle").click();
  await waitFor(() => !get("simulate").disabled, "a replacement fixture");
  check(get("replay").disabled && get("replay").hidden && !find(".event, .condition, .stat").length &&
        ![get("home").textContent, get("away").textContent].includes(away.name),
        "Changing both teams clears the custom recording");
  get("change-home").click();
  const search = get("team-search");
  search.value = away.name;
  search.dispatchEvent(new Event("input"));
  find("#team-options button")[0].click();
  await waitFor(() => !get("simulate").disabled, "the imported team on the other side");
  check(get("home").textContent === away.name && get("home-badge").src.startsWith("data:image/png;") &&
        find(".roster.home .player-name")[0].textContent.includes("Mia <Sky>"),
        "An imported team brings its edited lineup and image to the opposite side");
}

async function reloadSimulator() {
  const loaded = new Promise(resolve => app.addEventListener("load", resolve, { once: true }));
  app.contentWindow.location.reload();
  await loaded;
  await waitFor(() => !get("match").hidden, "the restarted engine");
}

// Keep the bytes in the parent test page so they survive a real simulator reload.
async function captureExport(button) {
  const win = app.contentWindow;
  const picker = win.showSaveFilePicker;
  let file;
  try {
    win.showSaveFilePicker = async ({ suggestedName }) => ({ createWritable: async () => ({
      write: async blob => {
        file = new File([await blob.arrayBuffer()], suggestedName, { type: blob.type });
      },
      close: async () => {},
    }) });
    get(button).focus();
    get(button).click();
    get("confirm-file").click();
    await waitFor(() => !get("team-files").open || !get("file-error").hidden, "the complete export");
    if (!file) throw new Error(get("file-error").textContent);
    check(app.contentDocument.activeElement === get(button), "Save As returns focus to " + button);
    return file;
  } finally {
    if (picker) win.showSaveFilePicker = picker;
    else delete win.showSaveFilePicker;
  }
}

async function checkSessionRoundTrip() {
  const focused = () => app.contentDocument.activeElement;
  const press = key => focused().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const card = name => Array.from(find("#directory button")).find(b => b.lastElementChild.firstChild.textContent === name);
  const fits = node => node.scrollWidth <= node.clientWidth;
  const editorClosed = () => waitFor(() => !get("lineup-editor").open, "the saved lineup");
  const resize = async (width, height) => {
    app.width = width;
    app.height = height;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  };
  function search(id, value, key) {
    const input = get(id);
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new KeyboardEvent("keydown", { key }));
  }
  async function create(name) {
    get("new-team").focus();
    get("new-team").click();
    await waitFor(() => get("lineup-editor").open, "a new lineup");
    typeTeamName(name);
  }

  await navigate("teams");
  setCupPrompts(false);
  await reloadSimulator();
  check(!get("cup-prompts").checked && !get("clear-world").hasAttribute("aria-haspopup"),
        "Turning off cup prompts survives a reload");
  check(!get("teams-view").hidden && !find("#directory li").length && get("replay").hidden,
        "Reloading Teams clears the previous collection and match");
  await resize(320, 540);
  await create("Draft");
  check(focused() === get("new-team-name"), "The new team name receives focus at 320px");
  typeTeamName("   ");
  get("save-team").click();
  check(get("lineup-editor").open && !get("editor-error").hidden &&
        focused() === get("new-team-name") && !find("#directory li").length,
        "A blank team name keeps the draft open and returns focus to the name");
  typeTeamName("Draft");
  const tools = get("lineup-editor").querySelector(".editor-tools");
  const buttons = [...tools.querySelectorAll("button")];
  const toolbarFits = () => fits(get("lineup-editor")) && fits(tools) && buttons.every(fits);
  check(toolbarFits(), "The lineup editor and its tools fit at 320px");
  // Exercise wider labels even on systems with a compact default font.
  for (const button of buttons) button.style.fontSize = "1rem";
  check(toolbarFits(), "Larger toolbar labels wrap without clipping at 320px");
  for (const button of buttons) button.style.removeProperty("font-size");
  get("cancel-lineup").click();
  check(focused() === get("new-team"), "Cancelling a generated draft returns focus to Create team");

  const home = "Café Comets";
  const away = "Harbour Hawks";
  await create("Comets");
  get("player-name-0").value = "  chaser 1  ";
  get("player-name-6").value = "Zoë";
  const skill = find("#editor-players input[type=range]")[6];
  skill.value = "9";
  skill.dispatchEvent(new Event("input", { bubbles: true }));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  context.fillStyle = "#4878ac";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const png = await new Promise(resolve => canvas.toBlob(resolve));
  chooseFile(get("badge-file"), new File([png], "comets.png", { type: "image/png" }));
  await waitFor(() => !get("save-team").disabled, "the uploaded badge");
  get("save-team").click();
  await editorClosed();
  search("directory-search", "comets", "ArrowDown");
  check(focused() === card("Comets"), "Down arrow moves from directory search to the first result");
  search("directory-search", "comets", "Enter");
  check(get("lineup-editor").open, "Enter opens a matching team in the directory");
  check(get("player-name-0").value === "", "A role label with different casing leaves the name field blank");
  get("rename-team").click();
  typeTeamName(home);
  await resize(667, 320);
  get("save-lineup").focus();
  const dialog = get("lineup-editor");
  const save = get("save-lineup").getBoundingClientRect();
  check(fits(dialog) && save.top >= dialog.getBoundingClientRect().top &&
        save.bottom <= dialog.getBoundingClientRect().bottom && fits(get("lineup-form")),
        "Landscape keyboard navigation brings the entire save button into view");
  get("save-lineup").click();
  await editorClosed();
  check(!get("directory-search").value && focused() === card(home),
        "Renaming a club clears the previous search and focuses the renamed card");
  await resize(320, 540);
  await create(away);
  get("change-badge").focus();
  get("change-badge").click();
  check(focused() === get("badge-search") && fits(get("badge-picker")), "Badge search opens with focus at 320px");
  await resize(320, 256);
  check(get("badge-options").clientHeight >= 100 && fits(get("badge-picker")),
        "A short badge picker reserves room for results");
  press("ArrowDown");
  const badges = find("#badge-options button");
  check(focused() === badges[0] && find('#badge-options button[tabindex="0"]').length === 1,
        "Badge results occupy one keyboard stop before Use default and Upload image");
  press("End");
  check(focused() === badges[badges.length - 1] && focused().tabIndex === 0 && badges[0].tabIndex === -1,
        "End takes the keyboard stop to the last badge");
  press("Home");
  press("ArrowDown");
  check(focused() === badges[1], "Down moves one row in the narrow badge list");
  press("Home");
  press("ArrowUp");
  check(focused() === get("badge-search"), "Up from the first row returns to search");
  await resize(320, 540);
  search("badge-search", "Ravenclaw", "Enter");
  check(focused() === get("change-badge") && hasBadge(get("editor-badge"), "/houses/ravenclaw.svg"),
        "Choosing a badge by keyboard returns to the editor");
  get("save-team").click();
  await editorClosed();
  await create("Removed club");
  get("save-team").click();
  await editorClosed();
  card("Removed club").click();
  get("remove-team").click();
  check(focused() === get("cancel-remove"), "Removal confirmation initially focuses Go back");
  get("confirm-remove").click();
  await editorClosed();
  check(focused() === get("new-team"), "Removing a custom club returns focus to Create team");
  setCupPrompts(true);
  check(fits(app.contentDocument.documentElement) && card(home) && card(away) && find("#directory li").length === 2,
        "The phone directory shows only the two remaining clubs");

  await navigate("exhibition");
  for (const [side, name] of [["home", home], ["away", away]]) {
    get("change-" + side).click();
    check(focused() === get("team-search") && fits(get("picker")), "The " + side + " team picker fits and focuses search");
    await resize(320, 256);
    check(get("team-options").clientHeight >= 100 && fits(get("picker")),
          "Short team pickers keep the results usable on the " + side + " side");
    await resize(320, 540);
    search("team-search", name, "Enter");
    await waitFor(() => !get("simulate").disabled, "the selected club");
    check(get(side).textContent === name && focused() === get("simulate"), "Keyboard selection updates the " + side + " lineup");
  }
  const roster = get("rosters").textContent;
  await play();
  get("skip").click();
  check(!get("replay").hidden && fits(app.contentDocument.documentElement), "Two original clubs complete a match at 320px");
  find('[aria-controls="lineups"]')[0].click();
  const finished = report();
  find(".roster.home .edit-lineup")[0].click();
  get("save-lineup").click();
  check(!get("lineup-editor").open && !get("replay").hidden && report() === finished && !get("simulate").disabled,
        "Saving an unchanged shared club closes immediately and preserves the replay");
  const file = await captureExport("export-teams");
  const saved = JSON.parse(await file.text());
  check(saved[0].players[0].name === "chaser 1",
        "A rename and an unchanged save preserve the trimmed role label's original casing");
  check(saved.length === 2 && saved[0].name === home && saved[1].name === away &&
        saved[0].players[6].name === "Zoë" && saved[0].players[6].skill === 9 &&
        saved[0].badge.startsWith("data:image/png;") && saved[1].badge === "house:ravenclaw",
        "The exported matchup contains the renamed club, customized player and both badge types");
  await navigate("teams");
  const collection = await captureExport("export-collection");
  check(await collection.text() === await file.text(), "Collection export excludes the old name and removed club");
  await navigate("exhibition");
  await reloadSimulator();
  check(get("cup-prompts").checked, "Turning cup prompts back on survives a reload");
  check(get("replay").hidden && get("score").textContent === "vs" && !get("rosters").textContent.includes(home),
        "A fresh exhibition has no old club or recording");
  get("import-teams").click();
  chooseFile(get("team-file"), file);
  await waitFor(() => !get("team-file").disabled, "the saved file preview");
  check(focused() === find("#file-teams input")[0] && find("#file-teams input:checked").length === 2 &&
        fits(get("team-files")), "The restored file focuses its first selected team and fits at 320px");
  get("confirm-file").click();
  await waitFor(() => !get("team-files").open || !get("file-error").hidden, "the restored matchup");
  check(focused() === get("simulate") && get("home").textContent === home && get("away").textContent === away &&
        get("rosters").textContent === roster && get("replay").hidden, "Reload and import restore both sides and all players without a recording");
  await Promise.all([get("home-badge").decode(), get("away-badge").decode()]);
  context.drawImage(get("home-badge"), 0, 0);
  check(context.getImageData(80, 80, 1, 1).data.join() === "72,120,172,255" &&
        hasBadge(get("away-badge"), "/houses/ravenclaw.svg"), "The uploaded artwork and house badge survive a reload");
  await navigate("teams");
  check(find("#directory li").length === 2 && card(home) && card(away), "Only the exported names return to My Teams");
  await navigate("exhibition");
  await play();
  get("skip").click();
  check(find("#stats .home")[0].textContent === home && find("#stats .away")[0].textContent === away,
        "The restored clubs can play another complete match");
}

async function checkCupSetup() {
  const original = report();
  const house = id => find('#cup-lineups [data-id="house:' + id + '"]')[0];
  const edit = id => house(id).querySelector(".cup-edit").click();
  const prepare = async () => {
    get("prepare-cup").click();
    await waitFor(() => !get("cup-review").hidden, "the four house lineups");
  };
  const save = async button => {
    get(button).click();
    await waitFor(() => !get("lineup-editor").open || !get("editor-error").hidden, "a cup edit");
    if (!get("editor-error").hidden) throw new Error(get("editor-error").textContent);
  };
  const discard = async () => {
    get("reset-cup").click();
    get("confirm-discard").click();
    await waitFor(() => !get("cup-setup").hidden, "cup setup");
  };
  const checkFit = async width => {
    app.width = width;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(app.contentDocument.documentElement.scrollWidth <= app.clientWidth &&
          [...find("#cups-view .house-card")].every(card => card.scrollWidth <= card.clientWidth),
          "House Cup setup fits at " + width + "px");
  };
  await navigate("cups");
  check(find("#cup-choices .house-card").length === 4 && !find("#cup-choices input").length,
        "Use My Teams offers four new lineups when no house is saved");
  await checkFit(320);
  await prepare();
  get("reset-cup").click();
  check(get("discard-cup").open && get("reset-cup").getAttribute("aria-haspopup") === "dialog",
        "House Cup setup changes ask for confirmation by default");
  find('#discard-cup [value="cancel"]')[0].click();
  setCupPrompts(false);
  get("reset-cup").click();
  await waitFor(() => !get("cups-view").inert, "changing House Cup setup");
  check(!get("cup-setup").hidden && !get("discard-cup").open && !get("reset-cup").hasAttribute("aria-haspopup"),
        "Changing House Cup setup returns immediately with prompts off");
  setCupPrompts(true);
  await prepare();
  check(find("#cup-lineups .player").length === 28 && find("#cup-lineups .team-rating").length === 4 &&
        find("#cup-lineups .badge img").length === 4, "Review shows four badges, ratings and all 28 players");
  await checkFit(320);
  await checkFit(768);
  await checkFit(1280);
  const privateHouse = house("gryffindor");
  edit("gryffindor");
  get("save-lineup").click();
  check(!get("lineup-editor").open && !get("cups-view").inert && house("gryffindor") === privateHouse,
        "Applying an unchanged private lineup closes the editor without rebuilding the cup draft");
  edit("gryffindor");
  get("player-name-0").value = "Avery";
  get("change-badge").click();
  find('#badge-options [data-id="country:DNK"]')[0].click();
  await save("save-team");
  check(house("gryffindor").textContent.includes("Avery") &&
        hasBadge(house("gryffindor").querySelector("img"), "DNK.svg") &&
        house("gryffindor").querySelector(".house-source").textContent === "My Teams",
        "Saving a generated lineup links its players and chosen badge");
  const saved = house("gryffindor").textContent;
  edit("gryffindor");
  check(get("rename-team").hidden && get("remove-team").hidden && get("editor-note").textContent.includes("My Teams"),
        "The linked editor explains shared changes and keeps the house name fixed");
  get("player-name-0").value = "Cancelled";
  get("change-badge").click();
  get("restore-badge").click();
  get("cancel-lineup").click();
  check(house("gryffindor").textContent === saved && hasBadge(house("gryffindor").querySelector("img"), "DNK.svg"),
        "Cancelling a cup edit preserves the lineup and badge");
  await navigate("teams");
  const savedHouse = () => find('#directory [data-id="house:gryffindor"] button')[0];
  savedHouse().click();
  check(get("player-name-0").value === "Avery" && hasBadge(get("editor-badge"), "DNK.svg") &&
        get("editor-note").textContent.includes("House Cup"), "My Teams keeps the saved lineup and warns about the link");
  get("player-name-0").value = "Robin";
  setDraftSkills(4, 9);
  check(get("draft-rating").textContent === "60", "My Teams updates a linked house rating live");
  await save("save-lineup");
  check(savedHouse().textContent.includes("Rating 60"), "The directory shows the saved rating");
  await navigate("cups");
  check(house("gryffindor").textContent.includes("Robin") &&
        house("gryffindor").querySelector(".team-rating").textContent === "Rating 60",
        "A My Teams edit updates the pending House Cup lineup and rating");
  await discard();
  const savedChoice = () => find("#cup-choices input")[0];
  check(savedChoice().checked, "Saved houses are selected by default");
  savedChoice().click();
  await prepare();
  edit("gryffindor");
  check(!get("player-name-0").value && !get("save-team").hidden, "A saved house can be left out for a fresh lineup");
  get("player-name-0").value = "Blair";
  get("save-team").click();
  check(get("replace-team").open && get("replace-note").textContent.includes("My Teams"),
        "Sharing a fresh lineup asks before replacing a saved house");
  get("cancel-replace").click();
  await save("save-lineup");
  check(house("gryffindor").textContent.includes("Blair"), "Declining replacement still permits a private edit");
  edit("gryffindor");
  get("save-team").click();
  await save("confirm-replace");
  await navigate("teams");
  savedHouse().click();
  check(get("player-name-0").value === "Blair", "Confirming replacement updates the shared player");
  get("remove-team").click();
  await save("confirm-remove");
  await navigate("cups");
  check(house("gryffindor").querySelector(".house-missing") && get("start-cup").disabled,
        "A removed house needs a new lineup before kickoff");
  house("gryffindor").querySelector("button").click();
  await waitFor(() => !!house("gryffindor").querySelector(".cup-edit"), "a replacement lineup");
  await discard();
  find('#cup-setup [value="temporary"]')[0].click();
  await prepare();
  edit("slytherin");
  check(get("save-team").hidden && get("save-lineup").textContent === "Apply to cup",
        "Temporary mode offers only cup edits");
  get("random-skills").click();
  await waitFor(() => !get("random-skills").disabled, "new private skills");
  get("player-name-6").value = "Sky";
  await save("save-lineup");
  await navigate("exhibition");
  check(report() === original && !get("replay").hidden, "Cup setup preserves an unrelated exhibition and replay");
  await navigate("cups");
  check(house("slytherin").textContent.includes("Sky"), "A temporary lineup survives navigation");
  await discard();
  await navigate("teams");
  check(find("#directory li").length === 2, "Temporary houses never enter the saved collection");
  await navigate("cups");
  find('#cup-setup [value="mine"]')[0].click();
  await prepare();
  edit("gryffindor");
  await save("save-team");
  await navigate("exhibition");
  get("change-home").click();
  find('#team-options [data-id="house:gryffindor"]')[0].click();
  await waitFor(() => get("home").textContent === "Gryffindor", "the shared exhibition house");
  await play();
  await navigate("cups");
  check(get("start-cup").disabled && house("gryffindor").querySelector("button").disabled &&
        !house("slytherin").querySelector("button").disabled,
        "A paused exhibition locks its linked house and leaves other cup lineups editable");
  await navigate("exhibition");
  get("skip").click();
  const finished = report();
  await navigate("cups");
  edit("gryffindor");
  check(get("editor-note").textContent.includes("clears the report"), "Linked edits warn before clearing an exhibition report");
  get("player-name-0").value = "Discarded";
  get("cancel-lineup").click();
  check(report() === finished && !get("replay").hidden, "Cancelling a linked edit keeps the exhibition recording");
  edit("gryffindor");
  get("player-name-0").value = "Alex";
  await save("save-lineup");
  check(get("replay").hidden && find("#rosters .home .player-name")[0].textContent.includes("Alex"),
        "Saving a linked cup edit updates the exhibition and clears its old recording");
}

async function checkCupDashboard() {
  // Continue with the linked Gryffindor lineup from checkCupSetup.
  const rows = () => [...find("#cup-standings tr")];
  const games = () => [...find("#cup-schedule li")];
  const editHome = () => find("#rosters .home .edit-lineup")[0];
  const savedHouse = () => find('#directory [data-id="house:gryffindor"] button')[0];
  const dashboard = () => get("cup-matchup").textContent + get("cup-dashboard").textContent;
  const completed = () => games().filter(game => game.querySelector(".cup-score").textContent.includes("–"));
  async function start() {
    get("start-cup").click();
    await waitFor(() => !get("cup-dashboard").hidden, "the cup dashboard");
  }
  async function close() {
    get(get("new-cup").hidden ? "close-cup" : "new-cup").click();
    get("confirm-discard").click();
    await waitFor(() => !get("cup-setup").hidden, "the next setup");
  }
  async function prepare() {
    get("prepare-cup").click();
    await waitFor(() => !get("cup-review").hidden, "lineups before kickoff");
  }
  async function advance(number) {
    const previous = rows().map(row => row.cells[1].textContent);
    const next = games()[number - 1];
    check(next.hasAttribute("aria-current") && [...next.querySelectorAll(".cup-house")].every(h =>
          get("cup-matchup").textContent.includes(h.textContent)), "Schedule and next matchup agree for game " + number);
    get("simulate-next").click();
    await waitFor(() => completed().length >= number, "fixture " + number);
    check(rows().every((row, i) => {
      const before = previous.indexOf(row.cells[1].textContent);
      const change = row.cells[0].querySelector(".rank-change");
      if (number === 1 || before === i) return !change;
      return change?.textContent === (before > i ? "↑" : "↓") + Math.abs(before - i) &&
        change.getAttribute("aria-label").includes("position " + (before + 1));
    }), "Rank arrows compare game " + number + " with the previous standings and ignore the opening draw");
    const table = rows().map(row => [...row.cells].slice(2).map(cell => Number(cell.textContent)));
    check(completed().length === number && get("cup-last").textContent.includes(
            completed().at(-1).querySelector(".cup-score").textContent) &&
          table.reduce((sum, stats) => sum + stats[0], 0) === 2 * number &&
          table.reduce((sum, stats) => sum + stats[5], 0) === number &&
          table.reduce((sum, stats) => sum + stats[4], 0) === 0 &&
          table.every(([p, w, d, l, diff, pts], i) => p === w + d + l && pts === w + d / 2 &&
            (!i || pts <= table[i - 1][5])), "Game " + number + " updates the ranked table exactly once");
  }
  await navigate("exhibition");
  const saved = await captureExport("export-teams");
  const pair = JSON.parse(await saved.text());
  check(pair[0].name === "Gryffindor" && !("badge" in pair[0]), "A default cup badge is omitted from team exports");
  await play();
  get("skip").click();
  const before = report();
  const rosters = get("rosters").textContent;
  await navigate("cups");
  await start();
  check(get("cup-review").hidden && games().length === 6 && !completed().length && rows().length === 4 &&
        rows().every(row => row.cells[2].textContent === "0") &&
        get("frozen-lineups").textContent.includes("Alex") && !find("#frozen-lineups button").length,
        "Kickoff freezes the four lineups and starts with a clean table and schedule");
  await advance(1);
  get("simulate-next").dispatchEvent(new MouseEvent("click", { detail: 2 }));
  check(!get("cups-view").inert && completed().length === 1, "The second click of a double click cannot skip a game");
  const first = dashboard();
  await navigate("teams");
  check(savedHouse().disabled && savedHouse().textContent.includes("House Cup") &&
        find("#directory button:enabled").length === 2, "Only the linked house is locked in Teams");
  get("new-team").click();
  await waitFor(() => get("lineup-editor").open, "an unrelated new draft");
  typeTeamName("gryffindor");
  check(get("save-team").disabled && get("editor-note").textContent.includes("House Cup"),
        "Creating a team cannot replace a cup participant");
  get("cancel-lineup").click();
  get("import-collection").click();
  pair[0].badge = null;
  chooseFile(get("team-file"), new File([JSON.stringify(pair)], "old-cup-teams.json", { type: "application/json" }));
  await waitFor(() => !get("team-file").disabled, "the locked import preview");
  check(find("#file-teams input").length === 2, "Older exports with an explicit null badge load both teams");
  check(get("confirm-file").disabled && !get("file-error").hidden && get("file-error").textContent.includes("House Cup"),
        "Import cannot overwrite a linked house during the cup");
  get("cancel-file").click();
  await navigate("exhibition");
  check(report() === before && !get("replay").hidden && editHome().disabled &&
        !find("#rosters .away .edit-lineup")[0].disabled, "The exhibition report remains available with only the linked lineup locked");
  get("replay").click();
  get("skip").click();
  check(editHome().disabled && report() === before, "Finishing an exhibition replay preserves the tournament lock");
  await navigate("cups");
  check(dashboard() === first, "Teams and Exhibition navigation preserve the cup independently");
  get("close-cup").click();
  find('#discard-cup [value="cancel"]')[0].click();
  check(dashboard() === first && editHome().disabled, "Cancelling abandonment preserves the scores and locks");
  for (let number = 2; number <= 6; number++) await advance(number);
  check(get("simulate-next").hidden && !find("#cup-schedule [aria-current]").length &&
        get("cup-matchup").textContent === rows()[0].cells[1].textContent && rows().every(r => r.cells[2].textContent === "3"),
        "After six matches the first-ranked house wins and no further match is available");
  const top = rows()[0].cells;
  check(get("house-record").textContent === top[3].textContent + " won · " + top[4].textContent + " drawn · " +
        top[5].textContent + " lost" && find("#cup-stage.champion .badge img")[0].src === top[1].querySelector("img").src &&
        [...find("#cup-standings .rank-change")].every(arrow => !arrow.getAnimations().length),
        "The House Cup banner preserves the champion's badge and record while rank arrows stay still");
  get("view-standings").click();
  check(app.contentDocument.activeElement === get("standings-title") && find("#cup-schedule .cup-replay").length === 6,
        "View standings focuses the final table and keeps every replay available");
  for (const width of [320, 390, 768, 1280]) {
    app.width = width;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(app.contentDocument.documentElement.scrollWidth <= app.clientWidth &&
          [...find("#cup-dashboard .card")].every(card => card.scrollWidth <= card.clientWidth),
          "The schedule and ranked table fit at " + width + "px");
  }
  await navigate("exhibition");
  check(!editHome().disabled && get("rosters").textContent === rosters && report() === before,
        "Full time releases the linked team without changing Exhibition");
  editHome().click();
  get("player-name-0").value = "After the cup";
  get("save-lineup").click();
  await waitFor(() => !get("lineup-editor").open, "the unlocked lineup");
  await navigate("cups");
  check(get("frozen-lineups").textContent.includes("Alex") && !get("frozen-lineups").textContent.includes("After the cup"),
        "A post-cup edit leaves the original cup lineup intact");
  find(".cup-replay")[0].click();
  await waitFor(() => !get("cup-viewer").hidden, "the archived lineup");
  check(get("cup-game-rosters").textContent.includes("Alex") && !get("cup-game-rosters").textContent.includes("After the cup"),
        "Replays keep the original players after a shared team changes");
  get("exit-replay").click();
  await waitFor(() => get("cup-viewer").hidden, "leaving the archived lineup");
  await close();
  await prepare();
  await start();
  await navigate("exhibition");
  await play();
  await navigate("cups");
  await close();
  await navigate("teams");
  check(savedHouse().disabled && !savedHouse().textContent.includes("House Cup"),
        "Abandoning a cup keeps the paused exhibition lock");
  await navigate("exhibition");
  get("skip").click();
  check(!editHome().disabled, "The linked house unlocks after both competitions end");
  await navigate("cups");
  find('#cup-setup [value="temporary"]')[0].click();
  await prepare();
  await start();
  await advance(1);
  await navigate("teams");
  check(!savedHouse().disabled, "Playing a private cup leaves same-name saved houses editable");
}

async function checkWatchedCup() {
  const game = id => get("cup-game-" + id);
  const tab = id => find('#cup-game-views [aria-controls="cup-game-' + id + '"]')[0].click();
  const progress = count => get("cup-progress").textContent.startsWith(count + " of ");
  const table = () => get("cup-standings").textContent;
  const savedHouse = () => find('#directory [data-id="house:gryffindor"] button')[0];
  const matchReport = () => ["phase", "weather", "outcome", "score", "events", "stats"].map(id => game(id).textContent).join("|");
  async function watch(number) {
    const before = table();
    get("watch-next").click();
    get("watch-next").click();
    get("simulate-next").click();
    await waitFor(() => !get("cup-viewer").hidden && !game("playback").hidden, "watched fixture " + number);
    check(table() === before && progress(number - 1) && game("score").textContent === "0 – 0" &&
          !find("#cup-game-events .event").length && get("watch-next").disabled && get("simulate-next").disabled &&
          get("export-cup").disabled && get("import-cup").disabled &&
          !get("cup-schedule").inert && [...find(".cup-replay")].every(button => !button.getClientRects().length) &&
          find("#cup-schedule [aria-current] .cup-score")[0].textContent === "In play",
          "Watching fixture " + number + " keeps its result out of the scoreboard, schedule and standings");
  }
  async function checkFinish(number) {
    await waitFor(() => progress(number) && !get("back-to-cup").disabled, "the recorded full-time result");
    const score = find("#cup-schedule .cup-score")[number - 1].textContent;
    check(game("score").textContent === score && game("phase").textContent.startsWith("Full time") &&
          find('#cup-viewer [data-play="snitch_caught"]').length === 1 &&
          find("#cup-game-events .snitch_caught").length === 1 &&
          find("#cup-game-events .snitch_caught .event-score")[0].textContent === score &&
          !get("cup-viewer").textContent.includes("Rematch"),
          "Watched game " + number + " records its full-time score once and offers no rematch");
    get("back-to-cup").click();
    check(get("cup-viewer").hidden && !get("cup-banner").hidden && progress(number) &&
          !game("events").children.length && !game("rosters").children.length && !game("away-badge").hasAttribute("src") &&
          game("weather").hidden && !game("weather").closest(".pitch").hasAttribute("data-weather"),
          "Returning to the dashboard clears the viewer and preserves game " + number);
  }
  await navigate("cups");
  get("close-cup").click();
  get("confirm-discard").click();
  await waitFor(() => !get("cup-setup").hidden, "a new linked cup");
  find('#cup-setup [value="mine"]')[0].click();
  get("prepare-cup").click();
  await waitFor(() => !get("cup-review").hidden, "linked cup lineups");
  find('#cup-lineups [data-id="house:slytherin"] .cup-edit')[0].click();
  get("player-name-6").value = "Cup seeker";
  get("change-badge").click();
  find('#badge-options [data-id="country:KOR"]')[0].click();
  get("save-lineup").click();
  await waitFor(() => !get("lineup-editor").open, "an independent cup badge");
  get("start-cup").click();
  await waitFor(() => !get("cup-dashboard").hidden, "the mixed tournament");
  await navigate("exhibition");
  await play();
  select("speed", "0.5");
  const exhibition = report();
  await navigate("cups");
  await watch(1);
  const ids = [...find("[id]")].map(node => node.id);
  check(new Set(ids).size === ids.length && game("speed").value === "1" &&
        !find("#cup-viewer .file-actions, #cup-viewer .change-team, #cup-viewer .edit-lineup").length,
        "Cup playback has independent controls and read-only teams");
  select("cup-game-speed", "2");
  await navigate("teams");
  check(savedHouse().disabled && game("phase").textContent.startsWith("Paused"),
        "Leaving a watched fixture pauses it with shared locks intact");
  const paused = matchReport();
  await navigate("exhibition");
  check(report() === exhibition && get("speed").value === "0.5" && get("pause").textContent.includes("Resume"),
        "The paused exhibition retains its own score, speed and clock");
  get("skip").click();
  const finished = report();
  await navigate("cups");
  check(matchReport() === paused && game("speed").value === "2" && game("pause").textContent.includes("Resume"),
        "Returning to Cups keeps the exact playback position and offers Resume");
  tab("conditions");
  check(!game("conditions").hidden && !game("weather").hidden &&
        find("#cup-game-factors dd")[0].textContent.startsWith("Weather: " + game("weather").textContent.trim() + " "),
        "The House Cup pitch matches the watched game's conditions");
  tab("lineups");
  check(!game("lineups").hidden && game("rosters").textContent.includes("Cup seeker") &&
        hasBadge(game("away-badge"), "KOR.svg"), "The viewer uses the frozen cup players and badge");
  tab("overview");
  for (const width of [320, 768, 1280]) {
    app.width = width;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(app.contentDocument.documentElement.scrollWidth <= app.clientWidth && game("skip").getClientRects().length,
          "Watched playback controls fit at " + width + "px");
  }
  game("pause").click();
  check(game("phase").textContent.startsWith("Live"), "Resume continues the watched game");
  game("pause").click();
  select("cup-game-filter", "points");
  game("next").click();
  check(find("#cup-game-events .event-score").length === 1 && find("#cup-game-stats .stat").length === 5,
        "Next highlight follows the cup filter and updates the statistics");
  check(get("match-update").textContent.includes(game("outcome").textContent),
        "The House Cup announces the selected scoring play");
  select("cup-game-filter", "all");
  game("skip").click();
  game("skip").click();
  const firstReport = matchReport();
  await checkFinish(1);
  const firstTable = table();
  check(find(".cup-replay").length === 1 && get("cup-schedule").querySelector("[aria-current] .cup-number").textContent === "2",
        "Only completed fixtures offer a replay");
  const replayFirst = find(".cup-replay")[0];
  replayFirst.click();
  await waitFor(() => !get("cup-viewer").hidden, "a mid-cup replay");
  check(game("score").textContent === "0 – 0" && get("cup-dashboard").hidden &&
        game("phase").textContent.startsWith("Replay") && !get("exit-replay").hidden,
        "Replay starts at kickoff with the original score out of view");
  await navigate("teams");
  check(savedHouse().disabled && game("phase").textContent.startsWith("Paused") &&
        get("export-cup").disabled && get("import-cup").disabled, "A paused replay preserves locks and blocks cup files");
  await navigate("cups");
  game("skip").click();
  check(matchReport() === firstReport && hasBadge(game("away-badge"), "KOR.svg"),
        "Replay reproduces the watched report and custom badge");
  get("back-to-cup").click();
  await waitFor(() => get("cup-viewer").hidden, "leaving the mid-cup replay");
  check(progress(1) && table() === firstTable && app.contentDocument.activeElement === replayFirst &&
        !get("cup-dashboard").hidden, "Returning from replay preserves the table and focuses the same fixture");

  for (let number = 2; number <= 5; number++) {
    get("simulate-next").click();
    await waitFor(() => progress(number), "simulated game " + number);
  }
  const beforeFinal = table();
  await watch(6);
  await navigate("teams");
  check(savedHouse().disabled && table() === beforeFinal && progress(5) && !get("cup-title").textContent.includes("champion") &&
        get("house-record").hidden && get("view-standings").hidden && !get("cup-stage").classList.contains("champion"),
        "A paused final keeps the champion hidden and all shared houses locked");
  await navigate("cups");
  // Drive the real playback clock through its natural ending without waiting for match minutes.
  const win = app.contentWindow;
  const original = win.setTimeout;
  try {
    win.setTimeout = (fn, delay, ...args) => original.call(win, fn, delay === 125 ? 0 : delay, ...args);
    select("cup-game-speed", "8");
    game("pause").click();
    await checkFinish(6);
  } finally {
    win.setTimeout = original;
  }
  check(get("watch-next").hidden && get("cup-matchup").textContent === find("#cup-standings tr")[0].cells[1].textContent,
        "Natural full time reveals the champion and closes the schedule");
  await navigate("teams");
  check(!savedHouse().disabled, "The watched final releases the linked house");
  await navigate("exhibition");
  check(report() === finished && !get("replay").hidden, "The finished exhibition recording survives the whole cup");
}

async function checkFinishCup() {
  const exhibition = report();
  const rosters = get("rosters").textContent;
  const dashboard = () => get("cup-banner").textContent + get("cup-dashboard").textContent;
  const savedHouse = () => find('#directory [data-id="house:gryffindor"] button')[0];
  await navigate("cups");
  const previous = dashboard();
  get("new-cup").click();
  find('#discard-cup [value="cancel"]')[0].click();
  check(dashboard() === previous && find(".cup-replay").length === 6, "Cancelling New cup preserves the champion and all six replays");
  get("new-cup").click();
  get("confirm-discard").click();
  await waitFor(() => !get("cup-setup").hidden, "fresh cup setup");
  check(!find(".cup-replay").length && get("champion-record").hidden && !get("frozen-lineups").children.length &&
        find('#cup-choices input[value="house:gryffindor"]')[0].checked, "New cup clears the old games and keeps saved houses available");
  get("prepare-cup").click();
  await waitFor(() => !get("cup-review").hidden, "new lineups");
  get("start-cup").click();
  await waitFor(() => !get("cup-dashboard").hidden, "a new schedule");
  get("simulate-next").click();
  await waitFor(() => find(".cup-replay").length === 1, "the first completed fixture");
  const before = dashboard();
  const score = find(".cup-score")[0].textContent;
  get("finish-cup").click();
  check(get("finish-dialog").open && get("finish-note").textContent.includes("5 matches"),
        "Finish cup confirms the number of unplayed matches");
  find('#finish-dialog [value="cancel"]')[0].click();
  check(dashboard() === before && !get("cups-view").inert, "Cancelling Finish cup keeps the next match available");
  get("finish-cup").click();
  get("confirm-finish").click();
  await waitFor(() => !get("new-cup").hidden, "bulk simulation");
  const winner = find("#cup-standings tr")[0];
  check(find(".cup-score")[0].textContent === score && find(".cup-replay").length === 6 &&
        get("cup-matchup").textContent === winner.cells[1].textContent && winner.classList.contains("champion") &&
        get("champion-record").textContent.startsWith(winner.cells[7].textContent + " points") && get("finish-cup").hidden,
        "Finish cup preserves the first game and celebrates the top-ranked house");
  const after = dashboard();
  for (const [index, button] of [...find(".cup-replay")].entries()) {
    button.click();
    await waitFor(() => !get("cup-viewer").hidden, "replay " + (index + 1));
    if (index === 0) {
      await navigate("teams");
      check(!savedHouse().disabled, "A finished cup replay leaves the shared house unlocked");
      await navigate("cups");
      get("exit-replay").click();
      await waitFor(() => get("cup-viewer").hidden, "ending a paused replay");
      check(dashboard() === after && get("cup-viewer").hidden && app.contentDocument.activeElement === button,
            "Leaving a paused replay returns to its schedule row without advancing");
      button.click();
      await waitFor(() => !get("cup-viewer").hidden, "reopened replay");
    }
    get("cup-game-skip").click();
    const row = button.closest("li");
    check(get("cup-game-score").textContent === row.querySelector(".cup-score").textContent &&
          get("cup-game-home").textContent === row.querySelector(".cup-house").textContent &&
          !get("back-to-cup").disabled && get("exit-replay").hidden, "Replay " + (index + 1) + " matches the schedule");
    get("back-to-cup").click();
    await waitFor(() => get("cup-viewer").hidden, "closing the replay");
  }
  check(dashboard() === after && !get("cup-dashboard").hidden, "All six replays leave the champion and standings unchanged");
  await navigate("exhibition");
  check(report() === exhibition && get("rosters").textContent === rosters, "New cup and Finish cup preserve Exhibition");
}

function tournamentFileControls(format) {
  const dialog = () => get("cup-files");
  const action = () => get("confirm-cup-file");
  const changes = () => get("confirm-cup-replace");
  async function preview(file) {
    if (!dialog().open) get("import-" + format).click();
    chooseFile(get("cup-file"), file);
    await waitFor(() => !get("cup-file").disabled, "tournament preview");
  }
  async function accept() {
    if (action().disabled) throw new Error("Tournament import unavailable. " + get("cup-file-error").textContent);
    action().click();
    await waitFor(() => !dialog().open || !get("cup-file-error").hidden, "restored tournament");
    if (dialog().open) throw new Error(get("cup-file-error").textContent);
  }
  async function save(name, fallback = false) {
    const win = app.contentWindow;
    const picker = win.showSaveFilePicker;
    const anchor = win.HTMLAnchorElement.prototype;
    const click = anchor.click;
    let file, download;
    try {
      win.showSaveFilePicker = fallback ? undefined : async ({ suggestedName }) => ({ createWritable: async () => ({
        write: async blob => { file = new File([await blob.arrayBuffer()], suggestedName, { type: blob.type }); },
        close: async () => {},
      }) });
      anchor.click = function () {
        download = win.fetch(this.href).then(r => r.blob()).then(blob => new File([blob], this.download, { type: blob.type }));
      };
      get("export-" + format).focus();
      get("export-" + format).click();
      await waitFor(() => !action().disabled || !get("cup-file-error").hidden, "tournament export");
      get("cup-filename").value = "bad/path";
      action().click();
      check(dialog().open && !get("cup-file-error").hidden, "Tournament export rejects a folder path");
      get("cup-filename").value = name;
      if (!fallback) {
        const savePicker = win.showSaveFilePicker;
        win.showSaveFilePicker = async () => { throw new win.DOMException("Cancelled", "AbortError"); };
        action().click();
        await waitFor(() => !action().disabled, "the cancelled tournament picker");
        check(dialog().open && get("cup-file-error").hidden && get("cup-filename").value === name &&
              app.contentDocument.activeElement === action(), "Cancelling Save As keeps the tournament file name and keyboard focus");
        win.showSaveFilePicker = savePicker;
      }
      action().click();
      await waitFor(() => !dialog().open || !get("cup-file-error").hidden, "saving tournament");
      if (download) file = await download;
      check(file?.name === name + ".json" && !!download === fallback && file.type === "application/json",
            "Tournament " + (fallback ? "download" : "Save As") + " uses the requested file name");
      return file;
    } finally {
      anchor.click = click;
      if (picker) win.showSaveFilePicker = picker;
      else delete win.showSaveFilePicker;
    }
  }
  return { dialog, action, changes, preview, accept, save };
}

async function checkTournamentFiles() {
  const { dialog, action, changes, preview, accept, save } = tournamentFileControls("cup");
  const choice = (house = "gryffindor") => find('#cup-file-houses input[value="house:' + house + '"]')[0];
  const allUnchecked = () => find("#cup-file-houses input").length === 4 && !find("#cup-file-houses :checked").length;
  const dashboard = () => get("cup-dashboard").textContent + get("cup-matchup").textContent;
  const fileOf = data => new File([JSON.stringify(data)], "tournament.json", { type: "application/json" });
  const focused = id => app.contentDocument.activeElement === get(id);
  const regionLabel = () => get(get("cups-view").getAttribute("aria-labelledby")).textContent;
  async function watchToEnd(number) {
    const table = get("cup-standings").textContent;
    get("watch-next").click();
    await waitFor(() => !get("cup-viewer").hidden, "watching fixture " + number);
    check(focused("cup-game-pause") && regionLabel().includes("Match " + number + " of 6") &&
          get("cup-standings").textContent === table && get("export-cup").disabled,
          "Watched fixture " + number + " opens at the playback controls with the pre-match table");
    get("cup-game-skip").click();
    await waitFor(() => !get("back-to-cup").disabled, "recording fixture " + number);
    check(focused("back-to-cup") && find("#cup-schedule .cup-score")[number - 1].textContent ===
          get("cup-game-score").textContent, "Full time records fixture " + number + " and focuses Back to cup");
    get("back-to-cup").click();
    check(focused(number === 6 ? "cup-matchup" : "watch-next") && !get("export-cup").disabled &&
          find(".cup-replay").length === number, "The dashboard offers export and every replay through fixture " + number);
  }

  await navigate("cups");
  get("new-cup").click();
  get("confirm-discard").click();
  await waitFor(() => !get("cup-setup").hidden, "new tournament setup");
  check(!get("import-cup").disabled && get("export-cup").hidden, "New cup offers import before any lineups exist");
  get("prepare-cup").click();
  await waitFor(() => !get("cup-review").hidden, "fresh cup lineups");
  find('#cup-lineups [data-id="house:slytherin"] .cup-edit')[0].click();
  const canvas = document.createElement("canvas");
  const png = await new Promise(resolve => canvas.toBlob(resolve));
  chooseFile(get("badge-file"), new File([png], "house.png", { type: "image/png" }));
  await waitFor(() => !get("save-lineup").disabled, "custom cup PNG");
  const badge = get("editor-badge").src;
  get("save-lineup").click();
  await waitFor(() => !get("lineup-editor").open, "the private cup lineup");
  get("start-cup").click();
  await waitFor(() => !get("cup-dashboard").hidden, "new cup dashboard");
  await watchToEnd(1);
  for (let n = 2; n <= 3; n++) {
    get("simulate-next").click();
    await waitFor(() => find(".cup-replay").length === n, "match " + n);
  }
  const partial = await save("Mid season");
  const snapshot = JSON.parse(await partial.text());
  const before = dashboard();
  const exhibition = report();
  check(snapshot.results.length === 3 && snapshot.lineups[1].badge === badge && badge.startsWith("data:image/png"),
        "A partial tournament includes three games and the original embedded badge");
  await preview(fileOf([]));
  check(!get("cup-file-error").hidden && action().disabled, "A team file cannot replace the tournament");
  await preview(fileOf({ ...snapshot, standings: [] }));
  check(get("cup-file-error").textContent.includes("standings") && action().disabled,
        "The preview explains an inconsistent saved table");
  const broken = structuredClone(snapshot);
  broken.lineups[0].badge = "data:image/png;base64,AAAA";
  await preview(fileOf(broken));
  check(get("cup-file-error").textContent.includes("badge") && action().disabled, "Invalid PNG data blocks restoration");
  await preview(partial);
  check(action().disabled && allUnchecked() && !get("cup-file-warning").hidden &&
        app.contentDocument.activeElement === find("#cup-file-houses input:enabled")[0],
        "Loading over a cup needs confirmation and keeps links optional");
  changes().click();
  choice().click();
  check(action().disabled && !changes().checked, "Changing a link asks for fresh replacement consent");
  get("cancel-cup-file").click();
  check(dashboard() === before && report() === exhibition, "Rejected and cancelled files preserve the current cup and Exhibition");
  await preview(partial);
  changes().click();
  await accept();
  check(!find("#rosters .home .edit-lineup")[0].disabled && report() === exhibition &&
        [...find("#frozen-lineups .house-source")].every(label => label.textContent === "Cup only"),
        "Importing without links releases the previous cup lock and leaves the exhibition report intact");
  await navigate("teams");
  check(!find('#directory [data-id="house:gryffindor"] button')[0].disabled,
        "A matching saved house stays editable while its private copy plays");
  await navigate("cups");
  await preview(partial);
  choice().click();
  changes().click();
  await accept();
  check(dashboard() === before && report() === exhibition && find("#rosters .home .edit-lineup")[0].disabled,
        "Opting back into a matching shared house restores its lock without replacing Exhibition");
  const changed = structuredClone(snapshot);
  changed.lineups[0].badge = "country:KOR";
  await preview(fileOf(changed));
  check(allUnchecked() && choice().disabled && !choice("slytherin").disabled &&
        get("cup-file-houses").textContent.includes("In play"), "A running cup protects a different saved lineup");
  get("cancel-cup-file").click();
  setCupPrompts(false);
  get("close-cup").click();
  check(get("discard-cup").open, "Abandoning a House Cup still needs confirmation with prompts off");
  find('#discard-cup [value="cancel"]')[0].click();
  get("finish-cup").click();
  check(!get("finish-dialog").open, "Finish cup runs immediately with prompts off");
  await waitFor(() => !get("new-cup").hidden, "completion before replacement");
  await preview(fileOf(changed));
  choice().click();
  check(action().disabled && get("cup-file-changes").textContent.includes("Gryffindor") &&
        get("cup-file-changes").textContent.includes("Exhibition"), "Replacement identifies the saved team and affected exhibition");
  changes().click();
  await accept();
  setCupPrompts(true);
  check(hasBadge(get("home-badge"), "KOR.svg") && get("replay").hidden &&
        find("#rosters .home .edit-lineup")[0].disabled, "Confirmed replacement synchronises and locks the exhibition participant");

  app.width = 320;
  await reloadSimulator();
  await navigate("cups");
  await preview(partial);
  check(find(".cup-file-house").length === 4 && get("cup-file-summary").textContent.includes("3 of 6") &&
        get("cup-file-summary").textContent.includes(snapshot.nextFixture.team1) &&
        allUnchecked() && !action().disabled && dialog().scrollWidth <= dialog().clientWidth,
        "A phone-sized import preview shows progress, the next match and optional saving");
  choice().click();
  await accept();
  check(dashboard() === before && find(".cup-replay").length === 3 &&
        find('#frozen-lineups [data-id="house:slytherin"] img')[0].src === badge,
        "Reload and import restore the exact schedule, standings, lineups and PNG");
  await navigate("teams");
  check(find("#directory li").length === 1 && find('#directory [data-id="house:gryffindor"] button')[0].disabled,
        "Only the explicitly saved house is added and locked");
  await navigate("cups");
  await watchToEnd(4);
  get("simulate-next").click();
  await waitFor(() => find(".cup-replay").length === 5, "simulating the fifth game after reload");
  await watchToEnd(6);
  check(regionLabel() === "House Cup champion" && get("cup-matchup").textContent ===
        find("#cup-standings tr")[0].cells[1].textContent, "The restored cup announces the highest-ranked house at full time");
  await navigate("teams");
  check(!find('#directory [data-id="house:gryffindor"] button')[0].disabled,
        "The watched final releases the house saved during import");
  await navigate("cups");
  const full = await save("Final", true);
  const complete = JSON.parse(await full.text());
  check(JSON.stringify(complete.results.slice(0, 3)) === JSON.stringify(snapshot.results),
        "Finishing a restored tournament preserves earlier recordings");
  await reloadSimulator();
  await navigate("cups");
  await preview(full);
  check(get("cup-file-summary").textContent.includes(complete.champion) && allUnchecked() &&
        find("#cup-file-houses input:enabled").length === 4,
        "Completed cups offer every lineup with all save choices unchecked");
  await accept();
  check(get("cup-matchup").textContent === complete.champion && find(".cup-replay").length === 6 &&
        !get("house-record").hidden && !find("#cup-stage.champion .badge")[0].getAnimations().length,
        "The completed cup opens with a still champion banner and six replays");
  await navigate("teams");
  check(!find("#directory li").length, "Opening completed results leaves My Teams empty");
  await navigate("cups");
  find(".cup-replay")[0].click();
  await waitFor(() => !get("cup-viewer").hidden, "the restored opening fixture");
  check(regionLabel() === "Replay · Match 1 of 6" && focused("cup-game-pause"),
        "The replay announces the recorded fixture and focuses its controls");
  get("cup-game-skip").click();
  check(get("cup-game-score").textContent === snapshot.schedule[0].score.join(" – ") &&
        find("#cup-game-events .event").length === snapshot.results[0].events.length,
        "The opening fixture replays from the archived result");
  get("back-to-cup").click();
  await waitFor(() => get("cup-viewer").hidden, "return to restored results");
  check(regionLabel() === "House Cup champion" && app.contentDocument.activeElement === find(".cup-replay")[0],
        "Leaving the archived replay restores the champion heading and focus");
  await preview(full);
  choice("slytherin").click();
  changes().click();
  await accept();
  check(find("#cup-schedule .cup-replay").length === 6 && get("cup-matchup").textContent === complete.champion &&
        find('#frozen-lineups [data-id="house:slytherin"] .house-source')[0].textContent === "From My Teams",
        "Saving a formerly private house from final results preserves the champion and all six replays");
  await navigate("teams");
  const saved = house => find('#directory [data-id="house:' + house + '"] button')[0];
  check(find("#directory li").length === 1 && !saved("slytherin").disabled &&
        find('#directory [data-id="house:slytherin"] img')[0].src === badge,
        "A house saved from a completed cup keeps its PNG and is immediately editable");
  await navigate("cups");
  get("new-cup").click();
  get("confirm-discard").click();
  await waitFor(() => !get("cup-setup").hidden, "a fully temporary cup");
  find('#cup-setup [value="temporary"]')[0].click();
  get("prepare-cup").click();
  await waitFor(() => !get("cup-review").hidden, "private lineups");
  get("start-cup").click();
  await waitFor(() => !get("cup-dashboard").hidden, "private schedule");
  for (let number = 1; number <= 6; number++) {
    await watchToEnd(number);
    if (number === 3) {
      const midway = dashboard();
      const temporary = await save("Private cup", true);
      await preview(temporary);
      check(allUnchecked() && choice("slytherin").closest("label").textContent.includes("Replace saved lineup") &&
            choice().closest("label").textContent.includes("Save to My Teams"),
            "A temporary tournament offers saving and replacement without preselecting any team");
      changes().click();
      await accept();
      check(dashboard() === midway, "Reopening an all-watched temporary cup preserves the exact fixture and table");
      await preview(temporary);
      choice().click();
      choice("slytherin").click();
      check(action().disabled && get("cup-file-changes").textContent.includes("Slytherin"),
            "Overwriting a saved house from a temporary tournament needs explicit confirmation");
      changes().click();
      await accept();
      await navigate("teams");
      check(find("#directory li").length === 2 && saved("gryffindor").disabled && saved("slytherin").disabled &&
            hasBadge(find('#directory [data-id="house:slytherin"] img')[0], "slytherin.svg"),
            "Only selected houses are saved or replaced and locked until the cup ends");
      await navigate("cups");
    }
  }
  await navigate("teams");
  check(find("#directory li").length === 2 && !saved("gryffindor").disabled && !saved("slytherin").disabled,
        "Finishing the imported temporary cup releases both selected houses");
  app.width = 1280;
}

function groupSkillsMatchStandings() {
  const teams = find("#world-standings .cup-house");
  const rows = [...find("#world-skills tr")];
  return rows.length === 4 && rows.every((row, i) => {
    const skills = [...row.querySelectorAll(".skill-values b")].map(b => Number(b.textContent));
    const rating = skills.reduce((sum, skill) => sum + skill, 0) + 3 * skills[6];
    return row.querySelector(".cup-house").textContent === teams[i].textContent &&
      row.querySelector("img").src === teams[i].querySelector("img").src &&
      skills.length === 7 && skills.every(skill => skill >= 1 && skill <= 10) &&
      Number(row.querySelector(".skill-rating").textContent) === rating;
  });
}

function checkFinalGroups(count, places) {
  const teams = new Set();
  const qualified = new Set();
  for (let group = 1; group <= count; group++) {
    select("world-group", String(group));
    const games = [...find("#world-schedule li")];
    const rows = [...find("#world-standings tr")];
    if (games.length !== 6 || !groupSkillsMatchStandings() || find("#world-standings .qualified").length !== places ||
        !rows[places - 1].classList.contains("qualification-line") ||
        find("#world-standings .qualified .advance-link").length !== places ||
        find("#world-standings .provisional").length) throw new Error("Missing results in Group " + group);
    const records = new Map();
    for (const game of games) {
      const score = game.querySelector("strong").textContent.split(" – ").map(Number);
      if (score.length !== 2 || !score.every(Number.isFinite) || !game.querySelector(".cup-replay")) {
        throw new Error("Missing score or replay in Group " + group);
      }
      game.querySelectorAll(".cup-house").forEach((team, side) => {
        const name = team.textContent;
        const record = records.get(name) || { wins: 0, draws: 0, losses: 0, diff: 0 };
        const margin = score[side] - score[1 - side];
        record[margin > 0 ? "wins" : margin < 0 ? "losses" : "draws"]++;
        record.diff += margin;
        records.set(name, record);
      });
    }
    rows.forEach((row, i) => {
      const name = row.querySelector(".cup-house").textContent;
      const stats = records.get(name);
      const actual = [...row.cells].slice(2, 7).map(cell => Number(cell.textContent));
      if (!stats || actual.join() !== [3, stats.wins, stats.draws, stats.losses, stats.diff].join() ||
          row.classList.contains("qualified") !== (i < places)) throw new Error("Incorrect final table for " + name);
      teams.add(name);
      if (i < places) qualified.add(name);
    });
  }
  check(teams.size === count * 4 && qualified.size === count * places,
        "All " + count + " group records agree with their fixtures and confirm " + qualified.size + " qualifiers");
  return qualified;
}

function checkCompletedBracket(qualifiers) {
  let entrants = [...qualifiers];
  const rounds = [...find("#bracket-rounds button")];
  let matches = 0;
  for (const [index, button] of rounds.entries()) {
    button.click();
    const names = [], winners = [];
    do {
      for (const card of find(".bracket-column.selected .bracket-game")) {
        const teams = [...card.querySelectorAll(".cup-house")].map(label => label.textContent);
        const scores = [...card.querySelectorAll(".bracket-score")].map(score => Number(score.textContent));
        const winner = card.querySelector(".winner .cup-house")?.textContent;
        const link = card.querySelector(".advance-link");
        if (index === rounds.length - 1 ? link : !link?.title.includes(winner)) {
          throw new Error("Incorrect next match link for " + winner);
        }
        if (teams.length !== 2 || scores.length !== 2 || !card.querySelector(".cup-replay") || !teams.includes(winner) ||
            scores[teams.indexOf(winner)] < Math.max(...scores)) throw new Error("Invalid knockout winner");
        if (scores[0] === scores[1] && !card.textContent.includes("Snitch")) throw new Error("Missing tie-break");
        names.push(...teams);
        winners.push(winner);
        matches++;
      }
      if (get("bracket-pages").hidden || get("bracket-next").disabled) break;
      get("bracket-next").click();
    } while (true);
    if (!index) {
      names.sort();
      entrants.sort();
    }
    if (JSON.stringify(names) !== JSON.stringify(entrants)) throw new Error("Incorrect pairings in " + button.textContent);
    entrants = winners;
  }
  check(matches === qualifiers.size - 1 && entrants.length === 1 &&
        entrants[0] === get("world-matchup").textContent && !get("world-new").hidden &&
        get("world-record-summary").textContent.match(/\d+/g).reduce((sum, n) => sum + Number(n), 0) === 3 + rounds.length,
        "All " + matches + " knockout winners advance in order and the final agrees with the champion and record");
  check(get("knockout-sort-label").hidden && get("knockout-skills").children.length === 1 &&
        find("#knockout-skills .cup-house")[0].textContent === entrants[0] && !find("#knockout-skills .skill-next").length,
        "The champion keeps its comparison row when browsing earlier rounds");
}

async function checkWorldCupSetup() {
  const timed = { team1: "Peru", team2: "Ghana", team1_score: 150, team2_score: 150, snitch_catcher: null };
  const tied = { ...timed, snitch_catcher: "Ghana" };
  const outcome = (result, stage) => app.contentWindow.matchOutcome(result, new Map(), stage);
  check(outcome(timed) === "Draw · Time expired" && outcome({ ...timed, team1_score: 160 }) === "Peru wins · Time expired",
        "A timed Canon group game can end in a draw or a win without a catch");
  check(outcome(tied).startsWith("Draw") && outcome(tied, "knockout").includes("Ghana advances") &&
        outcome(tied, "final").includes("Ghana wins the World Cup"), "The Snitch decides tied knockouts only");
  const button = id => get(id).click();
  const option = (name, value) => find('#world-setup [name="' + name + '"][value="' + value + '"]')[0].click();
  const rows = () => [...find("#world-groups .world-country")];
  const change = row => row.parentElement.querySelector(".world-change");
  const pick = id => find('#team-options [data-id="' + id + '"]')[0];
  const mine = get("team-filters").querySelector('[data-kind="mine"]');
  const swap = async () => {
    await send("world-confirm-action");
    check(!get("world-confirm").open, "Swap confirmation closes after applying the draw");
  };
  const game = id => get("world-game-" + id);
  const matchReport = () => ["score", "weather", "outcome", "events", "stats", "rosters", "factors"]
    .map(id => game(id).textContent).join("\n");
  const startReplay = async origin => {
    origin.click();
    await waitFor(() => !get("world-viewer").hidden, "World Cup replay");
    game("pause").click();
    check(get("world-progress").hidden && get("world-banner").hidden && !get("world-exit-replay").hidden &&
          game("score").textContent === "0 – 0" && !find("#world-game-events .event").length,
          "Replay hides the original score, table, bracket and champion");
  };
  const send = async id => {
    button(id);
    await waitFor(() => !get("cups-view").inert, id);
    if (!get("world-error").hidden) throw new Error(id + " failed");
  };
  const confirm = async id => {
    button(id);
    if (!get("world-confirm").open) throw new Error("Missing confirmation for " + id);
    await send("world-confirm-action");
  };
  const fit = async width => {
    app.width = width;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(app.contentDocument.documentElement.scrollWidth <= app.clientWidth &&
          [...find("#world-view .card")].every(card => card.scrollWidth <= card.clientWidth),
          "World Cup " + (get("world-setup").hidden ? get("world-title").textContent : "setup") + " fits at " + width + "px");
  };
  await navigate("teams");
  button("new-team");
  await waitFor(() => get("lineup-editor").open, "new World Cup club");
  typeTeamName("Harbour Owls");
  get("player-name-0").value = "Club captain";
  button("change-badge");
  find('#badge-options [data-id="house:hufflepuff"]')[0].click();
  await send("save-team");
  const longClub = "W".repeat(60);
  button("new-team");
  await waitFor(() => get("lineup-editor").open, "a maximum-length club name");
  typeTeamName(longClub);
  await send("save-team");
  await navigate("cups");
  button("new-cup");
  await send("confirm-discard");
  find('#cup-setup [value="mine"]')[0].click();
  for (const input of find("#cup-choices input")) if (!input.checked) input.click();
  await send("prepare-cup");
  button("show-world");
  check(get("house-view").hidden && !get("world-view").hidden && get("show-world").getAttribute("aria-pressed") === "true" &&
        get("cups-view").getAttribute("aria-labelledby") === "world-title", "Cups switches to World Cup setup");
  const notice = find(".fan-notice")[0];
  check(notice.getClientRects().length && notice.textContent.includes("Unofficial") &&
        notice.textContent.includes("Warner Bros."), "The fan project notice remains visible on Cups");
  get("world-rules").open = true;
  await fit(320);
  await fit(1280);
  option("mode", "mine");
  await send("draw-world");
  change(rows()[0]).click();
  pick("house:gryffindor").click();
  await waitFor(() => !get("cups-view").inert, "linking a house in both drafts");
  rows()[0].open = true;
  rows()[0].querySelector(".world-edit").click();
  check(get("editor-note").textContent.includes("both cups"), "A shared lineup warns before editing both drafts");
  get("player-name-0").value = "From the World Cup";
  await send("save-lineup");
  button("show-house");
  const sharedHouse = () => find('#cup-lineups [data-id="house:gryffindor"]')[0];
  check(sharedHouse().textContent.includes("From the World Cup"), "The House Cup receives World Cup edits");
  sharedHouse().querySelector(".cup-edit").click();
  get("player-name-0").value = "From the House Cup";
  await send("save-lineup");
  const houses = get("cup-lineups").textContent;
  button("show-world");
  check(rows()[0].textContent.includes("From the House Cup"), "The World Cup receives House Cup edits");
  await fit(320);
  function chooseClubByKeyboard(index) {
    const opener = change(rows()[index]);
    opener.focus();
    opener.click();
    const search = get("team-search");
    search.value = longClub;
    search.dispatchEvent(new Event("input"));
    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true });
    search.dispatchEvent(enter);
    check(enter.defaultPrevented && !get("picker").open, "An exact World Cup search consumes Enter once");
  }
  chooseClubByKeyboard(2);
  await waitFor(() => !get("cups-view").inert, "a keyboard replacement");
  check(rows()[2].textContent.includes(longClub) && app.contentDocument.activeElement === change(rows()[2]),
        "Replacing by keyboard returns focus to the same position");
  chooseClubByKeyboard(1);
  check(get("world-confirm").open && app.contentDocument.activeElement.value === "cancel" &&
        get("world-confirm").scrollWidth <= get("world-confirm").clientWidth,
        "A keyboard swap waits for confirmation and wraps long names on a phone");
  await swap();
  check(rows()[1].textContent.includes(longClub) && app.contentDocument.activeElement === change(rows()[1]),
        "The confirmed keyboard swap follows the selected team");
  await send("start-world");
  await send("world-next");
  check(get("world-last").textContent.includes(longClub) &&
        get("world-last").scrollWidth <= get("world-last").clientWidth,
        "The last result wraps the longest club name");
  await fit(320);
  await confirm("close-world");
  await fit(1280);
  for (const [size, fifa, canon] of [[16, 31, 27], [32, 63, 55], [64, 127, 111]]) {
    option("size", size);
    for (const [rules, total] of [["fifa", fifa], ["canon", canon]]) {
      option("rules", rules);
      check(get("world-format").textContent === size + " countries · " + total + " matches",
            size + "-country " + rules + " setup previews the correct match count");
    }
  }
  option("mode", "temporary");
  await send("draw-world");
  check(find('#world-setup [value="canon"]')[0].labels[0].querySelector("strong").textContent === "Canon" &&
        get("world-title").textContent === "World Cup · Canon", "Canon rules keep the same name from setup to draw");
  check(rows().length === 64 && find(".world-group").length === 16 && find(".world-country .player").length === 448 &&
        app.contentDocument.activeElement === get("world-review-title"), "The 64-country draw shows 16 groups and all 448 players");
  rows()[0].open = true;
  await fit(320);
  await fit(768);
  await fit(1280);
  select("world-filter", "16");
  check(find(".world-group:not([hidden])").length === 1 && !find(".world-group")[15].hidden,
        "Filtering the draw isolates the last group");
  rows()[60].open = true;
  rows()[60].querySelector(".world-edit").click();
  check(get("save-team").hidden && get("rename-team").hidden, "A temporary country's lineup stays private");
  get("player-name-0").value = "Temporary captain";
  await rejectRequest(get("save-lineup"), "world-cup", { cupId: -1 });
  check(get("lineup-editor").open && !get("editor-error").hidden && get("world-error").hidden &&
        get("player-name-0").value === "Temporary captain" && get("world-filter").value === "16" &&
        !rows()[60].textContent.includes("Temporary captain"),
        "A stale World Cup edit shows the error in the editor and preserves the filtered draw");
  await send("save-lineup");
  button("redraw-world");
  find('#world-confirm [value="cancel"]')[0].click();
  button("show-house");
  check(get("cup-lineups").textContent === houses, "The House Cup draft survives a World Cup draw");
  await send("start-cup");
  const houseSchedule = get("cup-schedule").textContent;
  button("show-world");
  check(rows()[60].textContent.includes("Temporary captain") && get("world-filter").value === "16" && rows()[60].open,
        "Cancelled redraw and switching cups preserve private edits and the selected group");
  const originalIds = rows().map(row => row.dataset.id);
  change(rows()[60]).click();
  check(get("picker").open && mine.hidden && app.contentDocument.activeElement === get("team-search") &&
        pick(originalIds[60]).disabled && pick(originalIds[0]).textContent.includes("Swap · Group 1"),
        "Temporary picker hides My Teams and identifies occupied positions across filtered groups");
  await fit(320);
  check(get("picker").scrollWidth <= get("picker").clientWidth && find("#team-options button").length === 241 &&
        !get("team-options").textContent.includes("Harbour Owls"), "Temporary choices show only countries and houses on a phone");
  get("team-filters").querySelector('[data-kind="house"]').click();
  check(find("#team-options button").length === 4 && !pick("house:gryffindor").disabled &&
        hasBadge(pick("house:gryffindor").querySelector("img"), "gryffindor.svg"),
        "Temporary houses use their default badges even when a saved house is playing");
  button("random-team");
  check(get("world-confirm").open && get("world-confirm-note").textContent.includes("cup-only edits"),
        "Random replacements skip occupied teams and warn before discarding private edits");
  find('#world-confirm [value="cancel"]')[0].click();
  change(rows()[60]).click();
  pick(originalIds[0]).click();
  check(get("world-confirm").open && get("world-confirm-note").textContent.includes("Group 16") &&
        get("world-confirm-note").textContent.includes("Group 1"), "A cross-group swap identifies both groups");
  find('#world-confirm [value="cancel"]')[0].click();
  check(rows().every((row, i) => row.dataset.id === originalIds[i]), "Cancelled swap preserves the entire draw");
  change(rows()[60]).click();
  pick(originalIds[0]).click();
  await swap();
  check(rows()[0].dataset.id === originalIds[60] && rows()[0].textContent.includes("Temporary captain") &&
        rows()[60].dataset.id === originalIds[0] && get("world-filter").value === "16" &&
        app.contentDocument.activeElement === change(rows()[60]), "A swap moves edited players and retains filter and focus");
  change(rows()[60]).click();
  pick(originalIds[61]).click();
  await swap();
  check(rows()[61].dataset.id === originalIds[0] && rows()[60].dataset.id === originalIds[61],
        "Two teams can also trade places inside a group");
  change(rows()[60]).click();
  button("random-team");
  await waitFor(() => !get("cups-view").inert, "a random country replacement");
  check(!originalIds.includes(rows()[60].dataset.id) && new Set(rows().map(row => row.dataset.id)).size === 64,
        "Random selection replaces just one country with an unused team");
  const drawIds = () => [...find("#world-groups .world-slot")].map(slot => slot.querySelector("details")?.dataset.id);
  const groupAction = (index, action) => find(".world-group")[index].querySelector(".world-" + action + "-group");
  const beforeClear = drawIds();
  groupAction(15, "clear").click();
  find('#world-confirm [value="cancel"]')[0].click();
  check(drawIds().every((id, i) => id === beforeClear[i]) && get("fill-world").disabled,
        "Cancelling a group clear preserves the full draw");
  groupAction(15, "clear").click();
  await send("world-confirm-action");
  const vacancies = () => find("#world-groups .world-empty");
  check(vacancies().length === 4 && groupAction(15, "clear").disabled && get("start-world").disabled &&
        !get("fill-world").disabled && get("world-filter").value === "16" &&
        app.contentDocument.activeElement === vacancies()[0] && rows().every((row, i) => row.dataset.id === beforeClear[i]),
        "Clearing a filtered group leaves four keyboard-accessible vacancies without shifting other teams");
  await fit(320);
  vacancies()[1].click();
  check(pick(beforeClear[0]).textContent.includes("Move from Group 1"), "Empty positions offer moves instead of swaps");
  pick(beforeClear[0]).click();
  await send("world-confirm-action");
  check(drawIds()[61] === beforeClear[0] && !drawIds()[0] && vacancies().length === 4 &&
        rows().some(row => row.dataset.id === beforeClear[0] && row.textContent.includes("Temporary captain")),
        "Moving an edited team to a vacancy transfers the vacancy to its old group");
  find(".world-group")[15].querySelector(".world-empty").click();
  pick(beforeClear[60]).click();
  await waitFor(() => drawIds()[60] === beforeClear[60], "choosing a new country for a vacancy");
  const partialDraw = drawIds();
  await send("fill-world");
  check(!vacancies().length && !get("start-world").disabled && get("fill-world").disabled &&
        new Set(drawIds()).size === 64 && drawIds().every((id, i) => !partialDraw[i] || id === partialDraw[i]) &&
        rows()[61].textContent.includes("Temporary captain"), "Fill completes even hidden groups and preserves chosen lineups");
  const beforeShuffle = drawIds();
  groupAction(15, "randomise").click();
  check(get("world-confirm-note").textContent.includes("Cup-only edits"), "Randomising an edited group warns before replacing it");
  await send("world-confirm-action");
  check(drawIds().every((id, i) => i < 60 ? id === beforeShuffle[i] : !beforeShuffle.includes(id)) &&
        app.contentDocument.activeElement === groupAction(15, "randomise"),
        "Randomise draws four fresh countries for just the selected group");
  await confirm("clear-world");
  check(vacancies().length === 64 && !get("world-filter").value && get("clear-world").disabled &&
        get("start-world").disabled && !get("fill-world").disabled, "Clear all groups resets the filter and prevents kickoff");
  groupAction(0, "randomise").click();
  await waitFor(() => rows().length === 4, "drawing an empty group");
  check(vacancies().length === 60 && get("start-world").disabled, "Drawing one empty group leaves every other vacancy open");
  await fit(1280);
  await confirm("redraw-world");
  check(!get("world-filter").value && rows().length === 64 && !get("world-groups").textContent.includes("Temporary captain"),
        "Confirmed redraw clears the private draft and resets the group filter");
  await confirm("change-world");
  option("size", 16);
  option("mode", "mine");
  await send("draw-world");
  const sideNames = [get("home").textContent, get("away").textContent];
  const id = rows().find(row => !sideNames.includes(row.querySelector("strong").firstChild.textContent)).dataset.id;
  const country = () => rows().find(row => row.dataset.id === id);
  const saved = () => find('#directory [data-id="' + id + '"] button')[0];
  const house = () => find('#directory [data-id="house:gryffindor"] button')[0];
  country().open = true;
  country().querySelector(".world-edit").click();
  get("player-name-0").value = "World captain";
  setDraftSkills(3, 10);
  check(get("draft-rating").textContent === "58", "World Cup edits update the rating live");
  button("change-badge");
  find('#badge-options [data-id="house:ravenclaw"]')[0].click();
  await send("save-team");
  check(country().dataset.source === "linked" && country().textContent.includes("World captain") &&
        country().querySelector(".world-rating").textContent === "58" &&
        hasBadge(country().querySelector("img"), "ravenclaw.svg") &&
        app.contentDocument.activeElement === country().querySelector(".world-edit"),
        "Saving a country links the new badge and players and restores keyboard focus");
  setCupPrompts(false);
  country().querySelector(".world-choose").click();
  await waitFor(() => !get("cups-view").inert, "generating a private lineup without a prompt");
  check(country().dataset.source === "private" && !country().textContent.includes("World captain"),
        "Generating a private lineup leaves a saved country available");
  country().querySelector(".world-edit").click();
  button("save-team");
  check(get("replace-team").open && get("replace-note").textContent.includes("My Teams"),
        "Replacing a saved country requires confirmation");
  button("cancel-replace");
  button("cancel-lineup");
  setCupPrompts(true);
  country().querySelector(".world-choose").click();
  check(get("world-confirm").open, "Re-enabling confirmations also applies to rebuilt lineup controls");
  await send("world-confirm-action");
  await navigate("teams");
  saved().click();
  check(get("editor-note").textContent.includes("World Cup") && get("player-name-0").value === "World captain",
        "My Teams warns before editing a World Cup link");
  get("player-name-0").value = "Shared captain";
  await send("save-lineup");
  await navigate("cups");
  check(country().textContent.includes("Shared captain"), "A shared change reaches the pending draw");
  const position = rows().indexOf(country());
  change(country()).click();
  const unused = [...find('#team-options [data-id^="country:"]')].find(b => !rows().some(row => row.dataset.id === b.dataset.id));
  get("team-search").value = unused.dataset.id.slice(8);
  get("team-search").dispatchEvent(new Event("input"));
  check(get("team-options").firstElementChild === pick(unused.dataset.id), "World Cup search recognises country codes");
  pick(unused.dataset.id).click();
  await waitFor(() => !get("cups-view").inert, "replacing a linked country");
  check(!country() && rows()[position].dataset.id === unused.dataset.id && saved(),
        "Replacing a linked country leaves the saved team in My Teams");
  change(rows()[position]).click();
  check(!mine.hidden, "Use My Teams offers saved countries in the picker");
  mine.click();
  check(hasBadge(pick(id).querySelector("img"), "ravenclaw.svg"), "The saved country keeps its custom badge");
  pick(id).click();
  await waitFor(() => !get("cups-view").inert, "linking a replacement from My Teams");
  check(country().dataset.source === "linked" && country().textContent.includes("Shared captain") &&
        rows()[position] === country(), "Choosing a saved country directly links its original players");
  const otherGroup = position < 4 ? 1 : 0;
  groupAction(otherGroup, "clear").click();
  await send("world-confirm-action");
  await send("fill-world");
  check(rows()[position] === country() && country().dataset.source === "linked" &&
        country().textContent.includes("Shared captain") && hasBadge(country().querySelector("img"), "ravenclaw.svg"),
        "Filling another group keeps the saved lineup and badge linked");
  change(rows()[5]).click();
  mine.click();
  const club = [...find("#team-options button")].find(b => b.textContent.includes("Harbour Owls"));
  club.click();
  await waitFor(() => !get("cups-view").inert, "adding a saved club");
  check(rows()[5].textContent.includes("Club captain") && rows()[5].dataset.source === "linked" &&
        hasBadge(rows()[5].querySelector("img"), "hufflepuff.svg"), "My Teams includes custom clubs with their badge and players");
  change(rows()[6]).click();
  mine.click();
  pick("house:gryffindor").click();
  await waitFor(() => !get("cups-view").inert, "adding a house from a running cup");
  check(rows()[6].dataset.source === "linked" && rows()[6].querySelector(".world-edit").disabled &&
        !get("start-world").disabled, "An active House Cup lineup can join the World Cup read-only");
  await navigate("exhibition");
  button("change-home");
  check(!get("team-filters").querySelector('[data-kind="house"]').hidden &&
        find("#team-options button:disabled").length === 2, "Exhibition restores its own filters and opponent exclusions");
  get("picker").close();
  await navigate("cups");
  await send("start-world");
  const table = () => [...find("#world-standings tr")];
  const next = () => find("#world-schedule [aria-current=step]")[0];
  const totals = column => table().reduce((sum, row) => sum + Number(row.cells[column].textContent), 0);
  check(table().length === 4 && totals(2) === 0 && !find("#world-standings small").length &&
        find("#world-schedule li").length === 6 && next() === get("world-schedule").firstChild,
        "The opening table has four unranked records, six fixtures and no premature qualifiers");
  const editedRow = find("#world-skills tr")[position];
  check(groupSkillsMatchStandings() && get("world-skills-title").textContent.includes("Group 1") &&
        [...editedRow.querySelectorAll(".skill-values b")].map(b => b.textContent).join() === "3,3,3,3,3,3,10" &&
        editedRow.querySelector(".skill-rating").textContent === "58" &&
        editedRow.querySelector(".skill-values span").title === "Shared captain",
        "Group comparison shows all seven kickoff skills, the edited captain and weighted rating");
  const opener = get("world-matchup").textContent;
  get("world-next-group").focus();
  for (let i = 0; i < 3; i++) button("world-next-group");
  check(get("world-group").value === "4" && app.contentDocument.activeElement === get("world-group"),
        "Reaching the last group keeps focus on the group chooser");
  get("world-prev-group").focus();
  for (let i = 0; i < 3; i++) button("world-prev-group");
  check(get("world-group").value === "1" && app.contentDocument.activeElement === get("world-group"),
        "Reaching the first group keeps focus on the group chooser");
  button("world-next-group");
  check(get("world-group").value === "2" && !next() && !get("world-current").hidden &&
        get("world-matchup").textContent === opener, "Browsing a future group keeps the next match unchanged");
  check(groupSkillsMatchStandings() && get("world-skills-title").textContent.includes("Group 2") &&
        get("world-skills").textContent.includes("Harbour Owls") && get("world-skills").textContent.includes("Gryffindor"),
        "The comparison follows group navigation and includes custom clubs and houses");
  await fit(320);
  check([...find("#world-skills td")].every(cell => cell.scrollWidth <= cell.clientWidth) &&
        find("#world-skills .skill-label")[0].getClientRects().length,
        "All role labels and seven skills fit without horizontal scrolling on a phone");
  const oldHeight = app.height;
  app.height = 270;
  await fit(568);
  await send("world-watch");
  const control = game("pause").getBoundingClientRect();
  check(app.contentDocument.activeElement === game("pause") && control.top >= 0 && control.bottom <= app.contentWindow.innerHeight &&
        get("match-update").textContent.includes(game("home").textContent),
        "A short World Cup viewer brings Pause into view and announces the fixture");
  app.height = oldHeight;
  check(get("world-tools").hidden && get("import-world").disabled && get("export-world").disabled,
        "Watching a match blocks World Cup file controls");
  check(get("world-watch-title").textContent.includes("Group 1") && game("score").textContent === "0 – 0" &&
        get("world-count").textContent === "0 of 27 played" && get("world-progress").hidden &&
        get("world-banner").hidden && get("world-exit-replay").hidden && find("#world-game-rosters .player").length === 14,
        "Watch next opens the scheduled group game with both lineups and no early result");
  button("show-house");
  check(!get("cup-dashboard").hidden && get("cup-schedule").textContent === houseSchedule &&
        game("phase").textContent.startsWith("Paused"),
        "Switching tournaments pauses the World Cup and preserves the House Cup schedule");
  button("show-world");
  game("pause").click();
  await navigate("teams");
  check(saved().disabled && game("phase").textContent.startsWith("Paused"), "Leaving Cups pauses playback and keeps country locks");
  await navigate("cups");
  check(get("cups-view").getAttribute("aria-labelledby") === "world-watch-title", "Returning to the viewer restores its heading");
  await fit(320);
  await fit(1280);
  await send("world-game-skip");
  const openingReport = matchReport();
  check(!get("world-back").disabled && get("world-progress").hidden && game("phase").textContent.startsWith("Full time") &&
        app.contentDocument.activeElement === get("world-back"), "Full time keeps the report open until Back to cup");
  button("world-back");
  check(get("world-count").textContent === "1 of 27 played" && get("world-group").value === "1" &&
        next() === get("world-schedule").children[1] && totals(2) === 2 && totals(6) === 0 &&
        find("#world-standings .provisional").length === 1 && !find("#world-standings .qualified").length,
        "One Canon fixture updates two records and marks one provisional leader");
  button("world-ties");
  check(get("world-head").textContent.includes("SCMin") && totals(4) === 0 && totals(5) === totals(6) &&
        totals(2) === (find("#world-schedule small").length ? 0 : 1),
        "Canon tie-breaks show catches, minutes, score difference and balanced points for and against");
  await fit(320);
  await fit(768);
  await fit(1280);
  button("world-round");
  check(get("world-confirm-note").textContent.includes("5 matches"), "Finish group counts only remaining matches");
  find('#world-confirm [value="cancel"]')[0].click();
  check(get("world-count").textContent === "1 of 27 played", "Cancelling group simulation leaves progress unchanged");
  await confirm("world-round");
  check(get("world-count").textContent === "6 of 27 played" && get("world-group").value === "1" &&
        get("world-stage").textContent.includes("Group 2") && find("#world-standings .qualified").length === 1 &&
        !find("#world-standings .advance-link").length &&
        !next() && get("world-ties").getAttribute("aria-pressed") === "true",
        "Finishing a group leaves its confirmed winner visible and stops before the next group");
  const firstReplay = find("#world-schedule .cup-replay")[0];
  await startReplay(firstReplay);
  button("world-game-skip");
  check(matchReport() === openingReport, "The original World Cup report and kickoff lineups replay exactly");
  await send("world-back");
  check(app.contentDocument.activeElement === firstReplay && get("world-group").value === "1" &&
        get("world-ties").getAttribute("aria-pressed") === "true" && get("world-count").textContent === "6 of 27 played",
        "A replay returns to its original group, tie-break tab and fixture without advancing");
  check(groupSkillsMatchStandings(), "Replaying a match preserves the final group comparison in standings order");
  button("world-current");
  button("world-record");
  check(get("world-group").value === "2" && totals(2) === 0 && next() &&
        get("world-current").hidden, "Return to the current group shows its unplayed schedule");
  const mixedFile = await tournamentFileControls("world").save("Mixed draw", true);
  await navigate("teams");
  check(saved().disabled && saved().textContent.includes("World Cup") && house().disabled && house().textContent.includes("House Cup"),
        "Both cups lock their own saved teams simultaneously");
  check(house().textContent.includes("World Cup") && find('#directory [data-id="' + club.dataset.id + '"] button')[0].disabled,
        "The shared house shows both locks and the custom club is locked too");
  await navigate("cups");
  await confirm("world-groups-finish");
  check(get("world-show-groups").nextElementSibling === get("world-show-bracket"),
        "Group stage comes before Knockouts in display and keyboard order");
  check(!get("world-bracket").hidden && get("world-tables").hidden && find(".bracket-game").length === 3 &&
        find(".bracket-final .bracket-placeholder").length === 2, "The Canon semifinals feed an undecided final");
  const knockoutNames = (filter = "tr") => [...find("#knockout-skills " + filter + " .cup-house")].map(el => el.textContent);
  const nextTeams = () => [...find("#world-matchup .cup-house")].map(el => el.textContent);
  const matchesNext = () => knockoutNames(".skill-next").sort().join() === nextTeams().sort().join();
  const semis = [...find(".bracket-column.selected .cup-house")].map(el => el.textContent);
  check(get("world-skills").hidden && !get("knockout-skills").hidden && !get("knockout-sort-label").hidden &&
        get("knockout-sort").value === "bracket" && knockoutNames().join() === semis.join() && matchesNext() &&
        find("#knockout-skills .skill-pair").length === 1 && find("#knockout-skills .skill-values b").length === 28,
        "Canon lists both semifinal pairings in bracket order and highlights the next match");
  select("knockout-sort", "rating");
  const ratings = [...find("#knockout-skills .skill-rating")].map(el => Number(el.textContent));
  check(ratings.every((value, i) => !i || value <= ratings[i - 1]) && matchesNext() && !find("#knockout-skills .skill-pair").length,
        "Rating order keeps the next match highlighted without grouping unrelated rows");
  select("knockout-sort", "name");
  check(knockoutNames().join() === [...semis].sort((a, b) => a.localeCompare(b, "en")).join() &&
        [...find(".bracket-column.selected .cup-house")].map(el => el.textContent).join() === semis.join(),
        "Alphabetical sorting leaves the bracket unchanged");
  button("world-show-groups");
  check(get("knockout-skills").hidden && get("knockout-sort-label").hidden && !get("world-skills").hidden &&
        groupSkillsMatchStandings(), "Group comparisons keep standings order independently of knockout sorting");
  const winners = checkFinalGroups(4, 1);
  check(get("world-count").textContent === "24 of 27 played" && get("world-stage").textContent === "Semifinals" &&
        !get("world-round").hidden && get("world-groups-finish").hidden &&
        [...find("#world-matchup .cup-house")].every(team => winners.has(team.textContent)),
        "The Canon group stage stops at a semifinal between group winners");
  await confirm("world-finish");
  check(get("world-stage").textContent.includes("champion") && find(".bracket-score").length === 6 &&
        get("world-next").hidden && !get("world-bracket").hidden, "Finish cup reveals the champion and all three knockout scores");
  checkCompletedBracket(winners);
  button("world-show-groups");
  checkFinalGroups(4, 1);
  button("world-show-bracket");
  await fit(320);
  await fit(1280);
  button("world-new");
  find('#world-confirm [value="cancel"]')[0].click();
  check(!get("world-progress").hidden && find(".bracket-score").length === 6,
        "Cancelling a new World Cup preserves the completed bracket");
  await confirm("world-new");
  check(!get("world-setup").hidden && !find(".bracket-game").length && !get("world-skills").children.length &&
        !get("knockout-skills").children.length && get("knockout-sort").value === "bracket",
        "Confirmed restart clears both comparisons and resets bracket order");
  await navigate("teams");
  check(!saved().disabled && house().disabled, "Closing the World Cup keeps the House Cup lock");
  await navigate("cups");
  option("size", 64);
  option("rules", "fifa");
  option("mode", "temporary");
  await send("draw-world");
  await send("start-world");
  await send("world-next");
  check(totals(7) === 1 && find("#world-standings .provisional").length === 2 &&
        !find("#world-standings .rank-change").length && find("#world-standings .provisional.qualification-line").length === 1 &&
        find("#world-group option").length === 16 && get("world-title").textContent === "World Cup · Standard",
        "Standard allocates one point and two provisional places per group");
  button("world-ties");
  check(!get("world-head").textContent.includes("SC") && totals(3) === totals(4),
        "Standard tie-breaks show scoring totals without Canon catch statistics");
  button("world-record");
  button("world-groups-finish");
  find('#world-confirm [value="cancel"]')[0].click();
  check(get("world-count").textContent === "1 of 127 played", "Cancelling Finish group stage preserves the first fixture");
  await confirm("world-groups-finish");
  button("world-show-groups");
  const qualifiers = checkFinalGroups(16, 2);
  check(get("world-count").textContent === "96 of 127 played" && get("world-stage").textContent === "Round of 32" &&
        [...find("#world-matchup .cup-house")].every(team => qualifiers.has(team.textContent)) &&
        get("world-next-group").disabled, "Standard keeps every group available at the start of the round of 32");
  const qualifier = find("#world-standings .qualified .cup-house")[0].textContent;
  find("#world-standings .advance-link")[0].click();
  const destination = app.contentDocument.activeElement;
  check(destination.closest(".bracket-column.selected") && destination.querySelector(".cup-house")?.textContent === qualifier &&
        get("world-count").textContent === "96 of 127 played", "Following a qualifier opens the right bracket page without playing");
  find("#bracket-rounds button")[0].click();
  button("world-show-groups");
  button("world-prev-group");
  button("world-show-bracket");
  check(find("#bracket-rounds button").length === 5 && !get("bracket-pages").hidden &&
        find(".bracket-game[aria-current]")[0].dataset.fixture === "97" && !find(".bracket-score").length,
        "The 32-team bracket starts with the first knockout fixture and no early scores");
  button("bracket-next");
  check(find(".bracket-game")[0].dataset.fixture === "101" && get("world-count").textContent === "96 of 127 played",
        "Paging through the opening round leaves the tournament unchanged");
  check(knockoutNames().length === 32 && new Set(knockoutNames()).size === 32 &&
        knockoutNames().every(name => qualifiers.has(name)) && matchesNext() &&
        knockoutNames().slice(8, 16).join() === [...find(".bracket-column.selected .cup-house")].map(el => el.textContent).join(),
        "The comparison covers every qualifier across bracket pages in fixture order");
  get("bracket-next").focus();
  button("bracket-next");
  button("bracket-next");
  check(get("bracket-next").disabled && app.contentDocument.activeElement === get("bracket-prev"),
        "The last bracket page moves focus to the available paging button");
  for (let i = 0; i < 3; i++) button("bracket-prev");
  check(get("bracket-prev").disabled && app.contentDocument.activeElement === get("bracket-next"),
        "Returning to the first page leaves a working keyboard control focused");
  await fit(320);
  check([...find(".bracket-column")].filter(col => col.clientWidth).length === 1,
        "A phone shows the selected knockout round");
  check([...find("#knockout-skills td")].every(cell => cell.scrollWidth <= cell.clientWidth) &&
        get("knockout-sort").getClientRects().length, "A phone fits the sort control and all 32 skill rows");
  await fit(1280);
  await send("world-watch");
  check(!find(".bracket-game .cup-replay").length && !find(".bracket-score").length &&
        get("world-watch-title").textContent.includes("Round of 32"), "Watching a knockout leaves the next pairing undecided");
  await send("world-game-skip");
  button("world-back");
  const winner = find(".bracket-game .winner .cup-house")[0].textContent;
  check(knockoutNames().length === 31 && knockoutNames()[0] === winner && matchesNext() &&
        get("knockout-skills").firstElementChild.textContent.includes("Awaits winner of match 98"),
        "The first winner stays in position with its deciding fixture while the losing team leaves");
  check(find('[data-fixture="113"] .cup-house')[0].textContent === winner &&
        find('[data-fixture="113"] .bracket-placeholder').length === 1 &&
        find(".bracket-game[aria-current]")[0].dataset.fixture === "98",
        "A single result fills one place in the next round and leaves the other undecided");
  find('[data-fixture="97"] .advance-link')[0].click();
  const nextSlot = app.contentDocument.activeElement;
  check(nextSlot.closest(".bracket-game")?.dataset.fixture === "113" && nextSlot.querySelector(".cup-house")?.textContent === winner &&
        get("world-count").textContent === "97 of 127 played", "Following a winner focuses the next fixture before the opponent is known");
  button("world-show-groups");
  check(get("world-group").value === "15" && find("#world-standings .qualified").length === 2,
        "Playing a knockout fixture preserves the selected final table");
  button("world-round");
  check(get("world-confirm-note").textContent.includes("15 matches"), "Finish round counts only the unplayed fixtures");
  find('#world-confirm [value="cancel"]')[0].click();
  check(get("world-count").textContent === "97 of 127 played", "Cancelling Finish round preserves progress");
  await send("world-next");
  const nextPair = [...find('[data-fixture="113"] .cup-house')].map(el => el.textContent);
  check(nextPair.length === 2 && knockoutNames().length === 30 && knockoutNames().slice(0, 2).join() === nextPair.join() &&
        [...find("#knockout-skills small")].slice(0, 2).every(el => el.textContent === "Match 113") && matchesNext(),
        "Adjacent winners pair up immediately while the rest of the round continues");
  select("knockout-sort", "rating");
  for (const [played, stage] of [[112, "Round of 16"], [120, "Quarterfinals"], [124, "Semifinals"], [126, "Final"]]) {
    await confirm("world-round");
    check(get("world-count").textContent === played + " of 127 played" && get("world-stage").textContent === stage &&
          !get("world-bracket").hidden && find(".bracket-game[aria-current]")[0].dataset.fixture === String(played + 1),
          "Finish round stops before " + stage + " and follows the next fixture");
    check(knockoutNames().length === 128 - played && matchesNext() && get("knockout-sort").value === "rating",
          stage + " keeps the chosen sort and only the remaining teams");
  }
  check(get("world-round").hidden && get("world-finish").hidden && get("world-next").textContent === "Simulate final",
        "The final has a single simulation control");
  await send("world-watch");
  check(get("world-watch-title").textContent.includes("Final") && get("world-new").hidden &&
        get("world-champion-actions").hidden && !get("world-live").classList.contains("champion"),
        "The champion stays hidden until the watched final ends");
  await send("world-game-skip");
  const finalReport = matchReport();
  button("world-back");
  check(get("world-watch").hidden && app.contentDocument.activeElement === get("world-stage"),
        "Returning from the final focuses the champion");
  checkCompletedBracket(qualifiers);
  const finalReplay = find(".bracket-final .cup-replay")[0];
  await startReplay(finalReplay);
  button("world-game-skip");
  check(matchReport() === finalReport, "Replaying the final preserves the full report");
  await send("world-back");
  check(app.contentDocument.activeElement === finalReplay, "Back to cup returns to the final card");
  find("#bracket-rounds button")[0].click();
  button("bracket-next");
  check(!get("world-champion-actions").hidden && get("world-last").textContent.includes("Standard final"),
        "The World Cup banner keeps the final available while browsing earlier rounds");
  await startReplay(get("replay-final"));
  button("world-game-skip");
  check(matchReport() === finalReport, "The banner opens the original final from any bracket page");
  await send("world-back");
  check(app.contentDocument.activeElement === get("replay-final") && get("bracket-range").textContent === "Page 2 of 4" &&
        !find("#world-live.champion .badge")[0].getAnimations().length,
        "Returning to the banner preserves the bracket page without repeating the celebration");
  const earlier = find('[data-fixture="101"] .cup-replay')[0];
  await startReplay(earlier);
  await send("world-exit-replay");
  check(app.contentDocument.activeElement === earlier && get("bracket-range").textContent === "Page 2 of 4" &&
        get("world-count").textContent === "127 of 127 played", "Leaving a replay early restores the original bracket page and card");
  await startReplay(find('[data-fixture="115"] .cup-replay')[0]);
  await fit(375);
  await send("world-exit-replay");
  check(app.contentDocument.activeElement === find('.selected [data-fixture="115"] .cup-replay')[0],
        "Narrowing the screen during a replay brings the original knockout round into view on return");
  await fit(320);
  await fit(768);
  await fit(1280);
  await confirm("world-new");

  // The detailed scenarios cover 16-country Canon and both 64-country cups.
  // Run the remaining formats through the same screen, including mobile replay.
  for (const [size, rules] of [[16, "fifa"], [32, "fifa"], [32, "canon"]]) {
    const label = size + "-country " + rules + " World Cup";
    option("size", size);
    option("rules", rules);
    await send("draw-world");
    if (size === 16) {
      setCupPrompts(false);
      const first = rows()[0].dataset.id;
      change(rows()[0]).click();
      pick(rows()[4].dataset.id).click();
      await waitFor(() => !get("cups-view").inert, "instant swap");
      check(rows()[4].dataset.id === first && !get("world-confirm").open &&
            !find(".world-clear-group")[0].hasAttribute("aria-haspopup"),
            "Swapping immediately updates the draw and keeps rebuilt buttons in sync");
      find(".world-clear-group")[0].click();
      await waitFor(() => !get("cups-view").inert, "instant clear");
      check(rows().length === 12 && get("start-world").disabled, "Clearing a group still blocks incomplete draws");
      await send("redraw-world");
      check(rows().length === 16 && !get("world-confirm").open, "Redraw needs no extra click with prompts off");
      await send("change-world");
      check(!get("world-setup").hidden && !get("world-confirm").open && !get("change-world").hasAttribute("aria-haspopup"),
            "Changing World Cup setup returns immediately with prompts off");
      await send("draw-world");
    }
    await send("start-world");
    if (size === 16) {
      button("close-world");
      check(get("world-confirm").open, "A started World Cup is protected even before its first match");
      find('#world-confirm [value="cancel"]')[0].click();
    }
    await send("world-watch");
    await send("world-game-skip");
    const score = game("score").textContent;
    button("world-back");
    check(find("#world-schedule strong")[0].textContent === score && app.contentDocument.activeElement === get("world-watch"),
          label + " records a watched opener and returns focus to Watch next");
    if (size === 16) {
      button("close-world");
      check(get("world-confirm").open, "Abandoning a World Cup still needs confirmation with prompts off");
      find('#world-confirm [value="cancel"]')[0].click();
      for (const [id, played] of [["world-round", 6], ["world-groups-finish", 24], ["world-round", 28], ["world-finish", 31]]) {
        await send(id);
        check(!get("world-confirm").open && get("world-count").textContent === played + " of 31 played",
              id + " stops at fixture " + played + " without a prompt");
      }
      setCupPrompts(true);
    } else await confirm("world-finish");
    button("world-show-groups");
    const entrants = checkFinalGroups(size / 4, rules === "fifa" ? 2 : 1);
    button("world-show-bracket");
    checkCompletedBracket(entrants);
    await fit(320);
    const final = find(".bracket-final .cup-replay")[0];
    const scores = [...find(".bracket-final .bracket-score")].map(node => node.textContent);
    const champion = get("world-matchup").textContent;
    await startReplay(final);
    button("world-game-skip");
    check(game("score").textContent === scores.join(" – ") && game("outcome").textContent.includes(champion) &&
          find('#world-viewer [data-play="snitch_caught"]').length === 1,
          label + " replays the final with the original score and winner");
    await send("world-back");
    check(app.contentDocument.activeElement === final && get("world-matchup").textContent === champion,
          label + " returns to the final without changing the champion");
    await fit(1280);
    await confirm("world-new");
  }
  button("show-house");
  button("close-cup");
  await send("confirm-discard");
  return mixedFile;
}

async function checkMixedWorldCupFile(file) {
  const { action, changes, preview, accept, save } = tournamentFileControls("world");
  const data = JSON.parse(await file.text());
  const club = data.lineups.find(slot => slot.name === "Harbour Owls");
  const house = "house:gryffindor";
  const choice = id => find('#cup-file-countries input[value="' + id + '"]')[0];
  const savedClub = () => find('#directory [data-id^="custom:"] button')[0];
  check(data.version === 2 && data.draw === "custom" && data.results.length === 6 &&
        club.players[0].name === "Club captain" && club.badge === "house:hufflepuff",
        "A custom World Cup file keeps the original club lineup and badge");
  await reloadSimulator();
  await navigate("cups");
  get("show-world").click();
  await preview(file);
  check(get("cup-file-summary").textContent.includes("Custom draw · 14 countries · 1 house · 1 club") &&
        !find("#cup-file-countries :checked").length && choice(club.id).closest("label").textContent.includes("Save to My Teams"),
        "A fresh session previews the mixed field with every team private by default");
  choice(club.id).click();
  choice(house).click();
  await accept();
  check(get("world-group").value === "2" && get("world-skills").textContent.includes("Club captain") &&
        get("world-skills").textContent.includes("Gryffindor") && groupSkillsMatchStandings(),
        "A mixed World Cup resumes with the correct group and kickoff lineups");
  const copy = await save("Resumed mixed draw", true);
  check(await copy.text() === await file.text(), "Re-export preserves the mixed draw and all completed recordings");
  await navigate("teams");
  check(savedClub().disabled && hasBadge(savedClub().querySelector("img"), "hufflepuff.svg") &&
        find("#directory li").length === 2, "Only the chosen club and house are saved and locked");
  await navigate("cups");
  const broken = structuredClone(data);
  broken.lineups[0].id = club.id;
  broken.lineups[0].name = club.name;
  broken.lineups[0].source = "linked";
  await preview(new File([JSON.stringify(broken)], "duplicate.json"));
  check(action().disabled && get("cup-file-error").textContent.includes("Group 2") &&
        get("world-count").textContent === "6 of 27 played", "A repeated club ID identifies the bad position and keeps the open cup");
  await preview(file);
  changes().click();
  await accept();
  await navigate("teams");
  savedClub().click();
  get("rename-team").click();
  typeTeamName("HARBOUR OWLS");
  get("player-name-0").value = "Local captain";
  get("save-lineup").click();
  await waitFor(() => !get("lineup-editor").open, "the local club edit");
  await navigate("exhibition");
  get("change-home").click();
  find('#team-options [data-id^="custom:"]')[0].click();
  await waitFor(() => get("home").textContent === "HARBOUR OWLS", "the local club in Exhibition");
  await navigate("cups");
  get("show-house").click();
  find('#cup-setup [value="mine"]')[0].click();
  get("prepare-cup").click();
  await waitFor(() => !get("cups-view").inert, "a shared House Cup draft");
  get("show-world").click();
  await preview(file);
  choice(club.id).click();
  choice(house).click();
  const warning = get("cup-file-changes").textContent;
  check(action().disabled && warning.includes("Replace HARBOUR OWLS") && warning.includes("Exhibition") &&
        warning.includes("House Cup draft"), "Import names the local club and warns about Exhibition and shared draft changes");
  changes().click();
  await accept();
  await navigate("exhibition");
  check(get("home").textContent === "HARBOUR OWLS" && find(".roster.home .player-name")[0].textContent.includes("Club captain"),
        "Confirmed replacement updates the matching local club and preserves its display name");
}

async function checkWorldCupFiles() {
  const { dialog, action, changes, preview, accept, save } = tournamentFileControls("world");
  const fileOf = data => new File([JSON.stringify(data)], "cup.json", { type: "application/json" });
  const click = id => get(id).click();
  const send = async id => {
    click(id);
    await waitFor(() => !get("cups-view").inert, id);
    if (!get("world-error").hidden) throw new Error(id + " failed");
  };
  const choice = id => find('#cup-file-countries input[value="' + id + '"]')[0];
  const saved = id => find('#directory [data-id="' + id + '"] button')[0];
  const filter = value => {
    get("cup-country-search").value = value;
    get("cup-country-search").dispatchEvent(new Event("input"));
  };
  const current = () => get("world-count").textContent + get("world-matchup").textContent +
    get("bracket-tree").textContent + get("world-standings").textContent;
  await navigate("cups");
  click("show-world");
  check(!get("import-world").disabled && get("export-world").hidden, "World Cup setup offers import before kickoff");
  const setup = get("world-setup").elements;
  setup.size.value = "64";
  setup.rules.value = "canon";
  setup.mode.value = "temporary";
  await send("draw-world");
  check(get("world-tools").hidden && get("import-world").disabled, "An unsaved draw stays protected during review");
  find(".world-country")[0].open = true;
  find(".world-edit")[0].click();
  get("player-name-0").value = "Checkpoint captain";
  const png = await new Promise(resolve => document.createElement("canvas").toBlob(resolve));
  chooseFile(get("badge-file"), new File([png], "country.png", { type: "image/png" }));
  await waitFor(() => !get("save-lineup").disabled, "custom World Cup PNG");
  const badge = get("editor-badge").src;
  await send("save-lineup");
  await send("start-world");
  click("world-round");
  await send("world-confirm-action");
  const groupFile = await save("After group one", true);
  click("world-groups-finish");
  await send("world-confirm-action");
  await send("world-next");
  const partial = await save("Knockout checkpoint");
  const snapshot = JSON.parse(await partial.text());
  const first = snapshot.lineups[0];
  const before = current();
  check(snapshot.results.length === 97 && snapshot.rules === "canon" && first.badge === badge &&
        first.players[0].name === "Checkpoint captain", "The file includes the draw, edited players, PNG and all 97 recordings");
  await preview(fileOf({ ...snapshot, format: "house-cup" }));
  check(action().disabled && get("cup-file-error").textContent.includes("House Cup"), "The wrong format points to the other cup");
  await preview(fileOf({ ...snapshot, champion: first.name }));
  check(action().disabled && get("cup-file-error").textContent.includes("champion"), "A false World Cup winner blocks import");
  await preview(groupFile);
  check(action().disabled && !changes().checked && !get("cup-file-warning").hidden,
        "Replacing the current World Cup requires confirmation");
  click("cup-country-skip");
  check(app.contentDocument.activeElement === changes() && action().disabled && !changes().checked,
        "Skipping countries focuses the required confirmation without consenting");
  changes().click();
  choice(first.id).click();
  check(!changes().checked && action().disabled, "Changing the country selection clears replacement consent");
  click("cancel-cup-file");
  check(current() === before, "Cancelling leaves the live knockout bracket and group table intact");
  await preview(groupFile);
  changes().click();
  await accept();
  check(get("world-group").value === "2" && get("world-stage-nav").hidden && !find(".bracket-game").length &&
        get("world-count").textContent === "6 of 111 played", "An earlier checkpoint clears the previous bracket and resumes in Group 2");

  app.width = 320;
  await reloadSimulator();
  await navigate("cups");
  click("show-world");
  await preview(partial);
  check(!action().disabled && get("cup-file-summary").textContent.includes("97 of 111") &&
        find("#cup-file-countries section").length === 16 && find("#cup-file-countries input").length === 64 &&
        !find("#cup-file-countries :checked").length && dialog().scrollWidth <= dialog().clientWidth &&
        app.contentDocument.activeElement === get("cup-country-search"),
        "A phone preview shows every group with 64 unchecked countries and focuses search");
  click("cup-country-skip");
  check(app.contentDocument.activeElement === action() && !find("#cup-file-countries :checked").length,
        "The keyboard shortcut bypasses all 64 optional choices without selecting any");
  filter("no matching country");
  check(get("cup-country-toggle").disabled && !find("#cup-file-countries p")[0].hidden, "An empty search cannot select hidden teams");
  filter(first.name);
  get("cup-country-search").focus();
  get("cup-country-search").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
  check(app.contentDocument.activeElement === find("#cup-file-countries label:not([hidden]) input:enabled")[0],
        "Down Arrow focuses the first available country in the filtered list");
  click("cup-country-toggle");
  check(choice(first.id).checked && !find("#cup-file-countries label[hidden] :checked").length,
        "Select shown includes only matching countries");
  filter("");
  click("cup-country-toggle");
  check(find("#cup-file-countries :checked").length === 64, "Select all includes all available countries");
  click("cup-country-toggle");
  choice(first.id).click();
  if (!get("cup-file-warning").hidden) changes().click();
  await accept();
  check(get("world-title").textContent.includes("Canon") && get("world-setup").elements.size.value === "64" &&
        get("world-count").textContent === "97 of 111 played" && !get("world-bracket").hidden &&
        find(".bracket-game[aria-current]")[0].dataset.fixture === "98" &&
        get("world-matchup").textContent.includes(snapshot.nextFixture.team1),
        "Reload and import restore the saved rules, bracket and next fixture");
  const opening = snapshot.rounds.find(round => !round.standings);
  const remaining = opening.fixtures.flatMap(game => game.winner ? [game.winner] : [game.team1, game.team2]);
  check([...find("#knockout-skills .cup-house")].map(el => el.textContent).join() === remaining.join() &&
        [...find("#knockout-skills .skill-next .cup-house")].map(el => el.textContent).join() ===
        [snapshot.nextFixture.team1, snapshot.nextFixture.team2].join(),
        "A mid-round import rebuilds the surviving field and next pairing from saved results");
  await navigate("teams");
  check(find("#directory li").length === 1 && saved(first.id).disabled && saved(first.id).querySelector("img").src === badge,
        "Only the selected country is added to My Teams and locked");
  await navigate("cups");
  click("world-show-groups");
  const restoredTeam = [...find("#world-skills tr")].find(row => row.querySelector(".cup-house").textContent === first.name);
  check(groupSkillsMatchStandings() && restoredTeam.querySelector("img").src === badge &&
        restoredTeam.querySelector(".skill-values span").title === "Checkpoint captain" &&
        [...restoredTeam.querySelectorAll(".skill-values b")].every((b, i) => Number(b.textContent) === first.players[i].skill),
        "Imported group comparisons use the archived players, skills and custom badge");
  find("#world-schedule .cup-replay")[0].click();
  await waitFor(() => !get("world-viewer").hidden, "restored World Cup replay");
  check(!get("world-game-weather").hidden &&
        snapshot.results[0].random_factors[0].startsWith("Weather: " + get("world-game-weather").textContent.trim() + " "),
        "World Cup replay restores the weather from the imported match");
  check(get("export-world").disabled && get("import-world").disabled &&
        get("world-game-rosters").textContent.includes("Checkpoint captain") && get("world-game-home-badge").src === badge,
        "An archived group replay uses the original names and PNG and blocks file controls");
  click("world-game-skip");
  check(get("world-game-score").textContent === snapshot.results[0].events.at(-1).score.join(" – "),
        "The restored group replay agrees with the exported score");
  await send("world-back");
  app.width = 1280;
  const changed = structuredClone(snapshot);
  changed.lineups[0].badge = "house:ravenclaw";
  await preview(fileOf(changed));
  check(choice(first.id).disabled, "An active World Cup prevents overwriting its linked country");
  click("cancel-cup-file");
  click("world-finish");
  await send("world-confirm-action");
  const completed = await save("World champions", true);
  const champion = get("world-matchup").textContent;
  await preview(fileOf(changed));
  choice(first.id).click();
  check(action().disabled && get("cup-file-changes").textContent.includes(first.name),
        "The preview names each saved country that would be replaced");
  changes().click();
  await accept();
  await navigate("teams");
  check(saved(first.id).disabled && hasBadge(saved(first.id).querySelector("img"), "ravenclaw.svg"),
        "Confirmed replacement updates My Teams and restores the tournament lock");
  await navigate("cups");
  await preview(completed);
  check(action().textContent === "Open results" && !find("#cup-file-countries :checked").length &&
        get("cup-file-summary").textContent.includes(champion), "The completed archive previews its champion without selecting teams");
  changes().click();
  await accept();
  const finalButton = find(".bracket-final .cup-replay")[0];
  check(!get("world-champion-actions").hidden && !find("#world-live.champion .badge")[0].getAnimations().length &&
        find("#world-matchup .badge img")[0].src === find(".bracket-final .winner img")[0].src,
        "An imported World Cup opens with a still banner and the original winner's crest");
  const final = JSON.parse(await completed.text()).results.at(-1);
  finalButton.click();
  await waitFor(() => !get("world-viewer").hidden, "archived World Cup final");
  click("world-game-skip");
  check(get("world-game-score").textContent === [final.team1_score, final.team2_score].join(" – ") &&
        find("#world-game-events .event").length === final.events.length &&
        get("world-game-outcome").textContent.includes(champion),
        "The archived final replays its saved events and score and names the same champion");
  await send("world-back");
  check(get("world-matchup").textContent === champion && !get("world-new").hidden &&
        app.contentDocument.activeElement === finalButton, "The archived replay returns focus to the final card");
  await navigate("teams");
  check(!saved(first.id).disabled && hasBadge(saved(first.id).querySelector("img"), "ravenclaw.svg"),
        "Private import releases old locks and preserves saved changes");
}

async function checkWorldCupDraft(send, badge) {
  const type = "world-cup";
  const initial = await send({ type, action: "setup", mode: "mine", size: 16, rules: "canon" });
  const draft = await send({ type, action: "redraw", cupId: initial.cupId, confirmed: true });
  const request = { type, cupId: draft.cupId };
  const [first, second, third] = draft.lineups;
  check(initial.cupId !== draft.cupId && draft.stage === "draft" &&
        draft.groups.flat().join() === draft.lineups.map(slot => slot.id).join() &&
        draft.lineups.every(slot => slot.source === "private"),
        "A World Cup redraw returns a fresh draft with private teams in group order");
  const selection = { type: "select", ids: [first.id, second.id] };
  await send(selection);
  first.players[0].name = "Saved captain";
  await send({ type: "import-teams", teams: [{ ...first, badge }], collectionOnly: true });
  const chosen = await send({ ...request, action: "choose", id: first.id, source: "linked" });
  check(chosen.lineups[0].badge === badge && chosen.lineups[0].players[0].name === "Saved captain",
        "Choosing a saved country brings its imported PNG and players into the draw");
  first.players[0].name = "Cup captain";
  const change = await send({ ...request, action: "edit", id: first.id, players: first.players, badge });
  check(change.entry.players[0].name === "Cup captain" && change.teams[0].players[0].name === "Cup captain",
        "A linked World Cup edit updates My Teams and Exhibition");
  first.players[0].name = "Exhibition captain";
  const lineup = { id: first.id, players: first.players, badge: "house:ravenclaw" };
  await send({ type: "save-lineup", lineup });
  const refreshed = await send({ ...request, action: "status" });
  check(refreshed.lineups[0].badge === lineup.badge && refreshed.lineups[0].players[0].name === "Exhibition captain",
        "An exhibition edit refreshes the linked country's players and emblem");
  const saved = await send({ ...request, action: "edit", id: third.id, players: third.players, save: true, badge });
  const cup = await send({ ...request, action: "start" });
  check(cup.lockedIds.join() === [first.id, third.id].sort().join() && saved.lineups[2].source === "linked" &&
        cup.rounds.every((group, i) => group.standings.every((row, j) => row.name === draft.lineups[4*i+j].name)),
        "Kickoff preserves the World Cup groups and locks only linked countries");
  await send({ ...request, action: "simulate-groups", fixtureNumber: 1 });
  const semi = await send({ ...request, action: "simulate-next", fixtureNumber: 25 });
  const { snapshot } = await send({ ...request, action: "export" });
  check(snapshot.format === "world-cup" && snapshot.version === 1 && snapshot.results.length === 25 &&
        snapshot.lineups[2].badge === badge && !("cupId" in snapshot) && !("lockedIds" in snapshot),
        "A World Cup checkpoint preserves completed matches and custom images without session locks");
  const invalid = { ...snapshot, champion: first.name };
  const rejected = await send({ ...request, action: "restore", confirmed: true, snapshot: invalid });
  check(rejected.fileError && (await send({ type, action: "status" })).cupId === request.cupId,
        "An inconsistent World Cup file returns a validation error and leaves the cup open");
  await send({ ...request, action: "discard", confirmed: true });
  const { preview } = await send({ type, action: "preview", snapshot });
  check(preview.linkOptions[first.id] === "link" && preview.linkOptions[second.id] === "save" &&
        preview.nextFixture.fixtureNumber === 26 && !preview.results, "World Cup preview offers per-country choices and the next semifinal");
  const restored = await send({ type, action: "restore", snapshot, links: { [third.id]: "link" } });
  check(restored.cupId !== request.cupId && restored.lockedIds.join() === third.id &&
        JSON.stringify(restored.rounds) === JSON.stringify(semi.rounds),
        "Restoring reconstructs the bracket and locks only the selected country");
  const resumed = { type, cupId: restored.cupId };
  const replay = await send({ ...resumed, action: "replay", fixtureNumber: 25 });
  check(JSON.stringify(replay.recording) === JSON.stringify(snapshot.results[24]),
        "A restored knockout replay keeps every event and statistic");
  await send({ ...resumed, action: "end-replay", fixtureNumber: 25 });
  const final = await send({ ...resumed, action: "finish-cup", confirmed: true, fixtureNumber: 26 });
  await send({ type: "save-lineup", lineup: { ...lineup, badge } });
  const frozen = await send({ ...resumed, action: "lineups" });
  check(!final.lockedIds.length && JSON.stringify(frozen.lineups) === JSON.stringify(saved.lineups),
        "The World Cup final releases the countries and keeps their original lineups and badges");
  await send({ ...resumed, action: "discard" });
}

async function checkWorldCupWorker(send) {
  const type = "world-cup";
  const draft = await send({ type, action: "setup", size: 16, rules: "canon", mode: "temporary" });
  const groups = draft.groups;
  const first = groups[0][0];
  groups[0][0] = null;
  const partial = await send({ type, action: "update-draw", cupId: draft.cupId, groups });
  check(partial.groups[0][0] === null && partial.size === 16 && partial.lineups.length === 15 &&
        partial.groups[1][0] === draft.lineups[4].id, "Empty draft positions preserve later groups");
  groups[0][0] = groups[1][0];
  groups[1][0] = first;
  const edited = await send({ type, action: "update-draw", cupId: partial.cupId, groups });
  const started = await send({ type, action: "start", cupId: edited.cupId });
  check(started.nextFixture.team1 === draft.lineups[4].name &&
        started.rounds[1].fixtures[0].team1 === draft.lineups[0].name,
        "The World Cup schedule uses the edited draw");
  await send({ type, action: "discard", cupId: started.cupId, confirmed: true });

  for (const size of [16, 32, 64]) {
    for (const rules of ["fifa", "canon"]) {
      const label = size + "-country " + rules + " World Cup";
      const groups = size / 4;
      const places = rules === "fifa" ? 2 : 1;
      const total = groups * (6 + places) - 1;
      const start = performance.now();
      const draw = await send({ type: "world-cup", action: "start", size, rules });
      const request = { type: "world-cup", cupId: draw.cupId };
      const cup = await send({ ...request, action: "finish-cup", fixtureNumber: 1, confirmed: true });
      const elapsed = Math.round(performance.now() - start);
      if (size === 64) {
        const bytes = new TextEncoder().encode(JSON.stringify(cup)).length;
        results.textContent += "\nBENCH " + label + " draw through final " + elapsed + " ms, summary " + bytes + " bytes";
      }
      const countries = new Set(draw.rounds.flatMap(group => group.standings.map(row => row.name)));
      check(draw.type === request.type && draw.rules === rules && draw.size === size &&
            draw.rounds.length === groups && countries.size === size && draw.nextFixture.fixtureNumber === 1 &&
            draw.rounds.every(group => !group.qualifiers.length && group.fixtures.length === 6 &&
              group.fixtures.every(game => game.score === null)), label + " draws distinct countries into groups of four");
      const { lineups } = await send({ ...request, action: "lineups" });
      check(lineups.length === size && lineups.every(team => countries.has(team.name) &&
            team.id.startsWith("country:") && team.players.length === 7), label + " has complete country lineups");
      const qualified = cup.rounds.slice(0, groups).flatMap(group => group.qualifiers);
      const bracket = cup.rounds[groups].fixtures;
      check(qualified.length === groups * places && bracket.length * 2 === qualified.length &&
            bracket.every(game => qualified.includes(game.team1) && qualified.includes(game.team2)),
            label + " advances the qualifiers into the bracket");
      const games = cup.rounds.flatMap(round => round.fixtures);
      const final = games.at(-1);
      check(cup.stage === "complete" && !cup.nextFixture && cup.played === total && cup.totalFixtures === total &&
            games.length === total && games.every((game, i) => game.fixtureNumber === i + 1 && game.score) &&
            final.winner === cup.champion && !JSON.stringify(cup).includes('"events"'),
            label + " finishes every fixture and returns a summary without recordings");
      const { recording } = await send({ ...request, action: "recording", fixtureNumber: total });
      check(recording.team1 === final.team1 && recording.team2 === final.team2 &&
            recording.events.at(-1).score.join() === final.score.join(), label + " returns the final on demand");
      await send({ ...request, action: "discard" });
    }
  }
}

async function checkTournamentWorker() {
  // Exercise the complete tournament independently of the setup screen.
  const worker = new Worker("../web/js/worker.js?v=13", { type: "module" });
  const startup = [];
  function exchange(message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Tournament worker timed out")), 95000);
      worker.onerror = event => {
        clearTimeout(timer);
        reject(new Error(event.message));
      };
      worker.onmessage = ({ data }) => {
        if (message.type === "init") startup.push(data.type);
        if (data.type === "connected" || data.type === "python") return;
        clearTimeout(timer);
        resolve(data);
      };
      worker.postMessage(message);
    });
  }
  async function send(message) {
    const data = await exchange(message);
    if (data.type === "error") throw new Error("Worker failed during " + data.phase);
    return data;
  }
  async function expectFailure(message, phase) {
    const data = await exchange(message);
    check(data.type === "error" && data.phase === phase && data.action === message.action,
          "Rejected " + message.type + " returns the correct error phase and action");
  }
  try {
    worker.postMessage({ type: "new-roster" });
    const ready = send({ type: "init" });
    worker.postMessage({ type: "init" });
    await ready;
    check(startup.join() === "connected,python,ready", "The worker starts once and reports each stage in order");
    await expectFailure({ type: "draft", id: "missing" }, "lineup");
    await expectFailure({ type: "import-teams", teams: [] }, "import");
    for (const type of ["cup", "world-cup"]) {
      await expectFailure({ type, action: "watch-next", cupId: 1, fixtureNumber: 1 }, type);
      const response = await send({ type, action: "preview", snapshot: {} });
      check(response.type === type && response.action === "preview" && !!response.fileError,
            "An invalid " + type + " preview returns a file error to the requesting cup");
    }
    const selection = { type: "select", ids: ["house:gryffindor", "house:slytherin"] };
    const [home, away] = (await send(selection)).teams;
    const badge = document.createElement("canvas").toDataURL("image/png");
    home.players[0].name = "Saved captain";
    await send({ type: "import-teams", teams: [{ ...home, badge }], collectionOnly: true });
    const draft = await send({ type: "cup", action: "setup", mode: "mine", linkedIds: [home.catalogueId] });
    const request = { type: "cup", cupId: draft.cupId };
    const [linked, generated] = draft.lineups;
    check(linked.source === "linked" && linked.badge === badge && linked.players[0].name === "Saved captain" &&
          generated.source === "private", "Cup setup mixes a saved house and its PNG with fresh lineups");
    linked.players[0].name = "Cup captain";
    const shared = await send({ ...request, action: "edit", id: linked.id, players: linked.players, badge });
    check(shared.entry.players[0].name === "Cup captain" && shared.teams[0].players[0].name === "Cup captain",
          "A linked edit updates My Teams and Exhibition");
    const lineup = { id: linked.id, players: home.players, badge: "country:KOR", save: true };
    await send({ type: "save-lineup", lineup });
    const updated = await send({ ...request, action: "status" });
    check(updated.lineups[0].players[0].name === "Saved captain" && updated.lineups[0].badge === lineup.badge,
          "Exhibition edits update the linked cup lineup and badge");
    const exhibition = await send(selection);
    let cup = await send({ ...request, action: "start" });
    check(cup.lockedIds.length === 1 && cup.lockedIds[0] === linked.id,
          "Only the linked house is locked outside the cup");
    check(cup.schedule.length === 6 && cup.standings.length === 4 &&
          cup.schedule.every(game => game.score === null), "House Cup opens with six unplayed fixtures");
    for (let fixtureNumber = 1; fixtureNumber <= 6; fixtureNumber++) {
      cup = await send({ ...request, action: "simulate-next", fixtureNumber });
      const game = cup.schedule[fixtureNumber - 1];
      const { recording } = await send({ ...request, action: "recording", fixtureNumber });
      check(game.team1 === recording.team1 && game.team2 === recording.team2 &&
            game.score.join() === recording.events.at(-1).score.join() &&
            cup.standings.reduce((sum, row) => sum + row.points, 0) === fixtureNumber,
            "House Cup fixture " + fixtureNumber + " agrees with its recording and table");
    }
    check(cup.nextFixture === null && cup.champion === cup.standings[0].name,
          "House Cup ends with the top-ranked house as champion");
    const after = await send(selection);
    check(JSON.stringify(exhibition.teams) === JSON.stringify(after.teams),
          "Cup games leave the same houses in Exhibition untouched");
    const match = await send({ type: "simulate" });
    check(match.type === "result" && match.result.team1 === home.name && match.result.team2 === away.name,
          "The exhibition result belongs to the selected teams");
    await expectFailure(selection, "selection");
    const status = await send({ type: "cup", action: "status" });
    check(status.champion === cup.champion && JSON.stringify(status.schedule) === JSON.stringify(cup.schedule),
          "Playing an exhibition preserves the finished cup");
    worker.postMessage({ type: "lock", value: false });
    const unlocked = await send(selection);
    check(unlocked.type === "selected" && JSON.stringify(unlocked.teams) === JSON.stringify(exhibition.teams),
          "Unlocking after playback allows selection again with the same rosters");
    await send({ type: "save-lineup", lineup: { ...lineup, badge } });
    const frozen = await send({ ...request, action: "lineups" });
    check(!cup.lockedIds.length && frozen.lineups[0].badge === lineup.badge,
          "Full time releases the shared team and preserves the cup badge");
    await send({ ...request, action: "discard" });
    const temporary = await send({ type: "cup", action: "setup", mode: "temporary" });
    const local = { type: "cup", cupId: temporary.cupId };
    const privatePlayers = temporary.lineups[0].players;
    privatePlayers[0].name = "Private captain";
    await send({ ...local, action: "edit", id: linked.id, players: privatePlayers, badge: away.catalogueId });
    const independent = await send({ ...local, action: "start" });
    const unchanged = await send(selection);
    check(!independent.lockedIds.length && unchanged.teams[0].players[0].name === "Saved captain" &&
          temporary.lineups.every(slot => slot.source === "private" && !slot.badge),
          "Temporary cup edits stay separate from saved and selected houses");
    const file = async fields => (await send({ ...fields, action: "export" })).snapshot;
    await send({ ...local, action: "discard", confirmed: true });
    const linkedDraft = await send({ type: "cup", action: "setup", mode: "mine", linkedIds: [linked.id] });
    const live = { type: "cup", cupId: linkedDraft.cupId };
    await send({ ...live, action: "start" });
    for (let fixtureNumber = 1; fixtureNumber <= 3; fixtureNumber++) {
      await send({ ...live, action: "simulate-next", fixtureNumber });
    }
    const snapshot = JSON.parse(JSON.stringify(await file(live)));
    check(snapshot.version === 1 && snapshot.results.length === 3 && snapshot.lineups[0].badge === badge,
          "The worker exports the embedded badge and exactly three complete recordings");
    await send({ ...live, action: "discard", confirmed: true });
    const { preview } = await send({ type: "cup", action: "preview", snapshot });
    check(preview.nextFixture.fixtureNumber === 4 && preview.linkOptions[linked.id] === "link",
          "A tournament preview recognises the matching saved lineup and next game");
    const restored = await send({ type: "cup", action: "restore", snapshot, links: { [linked.id]: "link" } });
    const resumed = { type: "cup", cupId: restored.cupId };
    check(restored.lockedIds[0] === linked.id && JSON.stringify(await file(resumed)) === JSON.stringify(snapshot),
          "Reconnecting a saved house restores the checkpoint and locks the shared team");
    await send({ ...resumed, action: "finish-cup", fixtureNumber: 4, confirmed: true });
    const full = await file(resumed);
    const archive = await send({ ...resumed, action: "restore", confirmed: true, snapshot: full });
    const first = await send({ type: "cup", action: "recording", cupId: archive.cupId, fixtureNumber: 1 });
    check(!archive.lockedIds.length && !archive.nextFixture && archive.champion === full.champion &&
          full.results.length === 6 && JSON.stringify(first.recording) === JSON.stringify(snapshot.results[0]),
          "A restored final table keeps the first game from the partial file and all six replays");
    await checkWorldCupDraft(send, badge);
    await checkWorldCupWorker(send);
    check(JSON.stringify(await file({ type: "cup", cupId: archive.cupId })) === JSON.stringify(full),
          "World Cups leave the archived House Cup intact");
  } finally {
    worker.terminate();
  }
}

async function run() {
  await waitFor(() => !get("match").hidden, "the engine");
  check(find(".player").length === 14 && get("home").textContent !== get("away").textContent, "Worker starts with two distinct temporary teams");
  get("export-teams").click();
  check(get("team-files").open && find("#file-teams input:checked").length === 2,
        "Export opens with both starting teams selected before any team changes");
  get("cancel-file").click();
  for (const side of ["home", "away"]) {
    find(".roster." + side + " .edit-lineup")[0].click();
    check(get("lineup-editor").open && get("editor-title").textContent === get(side).textContent,
          "Edit lineup opens for the starting " + side + " team");
    get("cancel-lineup").click();
  }
  const homeBadge = get("home-badge");
  const awayBadge = get("away-badge");
  await Promise.all([homeBadge.decode(), awayBadge.decode()]);
  check([homeBadge, awayBadge].every(image => image.src.includes("/assets/flags/")),
        "Starting teams use the country flag directory");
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
    check(hasBadge(image, "/assets/" + file + ".svg"), "Local artwork loads for " + id);
  }
  showBadge(image, identify({ name: "Denmark" }, catalogue));
  image.dispatchEvent(new Event("error"));
  await image.decode();
  check(hasBadge(image, "/assets/neutral.svg") && image.onerror === null,
        "Missing artwork falls back once to the neutral shield");
  check(get("speed").value === "1", "Playback defaults to 1×");
  check(get("weather").hidden && !find(".pitch[data-weather]").length,
        "The starting pitch stays neutral until the first simulation");
  await checkPreferences();
  await checkNavigation();
  checkPlayFeedback();
  await checkStartupRecovery();
  await play();
  check(!get("weather").hidden &&
        find("#factors dd")[0].textContent.startsWith("Weather: " + get("weather").textContent.trim() + " "),
        "The Exhibition pitch matches the engine weather while paused");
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
  await checkLineups();
  await checkTeamFiles();
  await checkSessionRoundTrip();
  await checkCupSetup();
  await checkCupDashboard();
  await checkWatchedCup();
  await checkFinishCup();
  await checkTournamentFiles();
  const mixedFile = await checkWorldCupSetup();
  await checkWorldCupFiles();
  await checkMixedWorldCupFile(mixedFile);
  await checkTournamentWorker();
  results.textContent += "\nAll checks passed.";
  results.dataset.state = "passed";
}

// Exercise the default on every run without changing a returning player's preference.
const promptKey = "quidditch.skipCupPrompts";
const previousPrompts = localStorage.getItem(promptKey);
localStorage.removeItem(promptKey);
app.addEventListener("load", () => {
  run().catch(error => {
    results.textContent += "\nFAIL " + error.message;
    results.dataset.state = "failed";
  }).finally(() => {
    if (previousPrompts === null) localStorage.removeItem(promptKey);
    else localStorage.setItem(promptKey, previousPrompts);
  });
}, { once: true });
app.src = "../web/";
