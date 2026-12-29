"use strict";

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function teamRatingLabel(players) {
  const label = element("span", "team-rating", "Rating " + teamRating(players));
  label.title = teamRatingHint;
  return label;
}

function playerList(team) {
  const list = element("ul", "players");
  for (const player of team.players) {
    const row = element("li", "player");
    const placeholder = new RegExp("^" + player.role + "( \\d+)?$", "i").test(player.name);
    const name = element("span", "player-name", placeholder
      ? player.role + player.name.slice(player.role.length) : player.name);
    if (!placeholder) {
      name.append(element("small", "", player.role));
    }
    const meter = element("span", "meter");
    meter.style.setProperty("--skill", player.skill * 10 + "%");
    row.append(name, meter, element("strong", "rating", player.skill));
    list.append(row);
  }
  return list;
}

function cupReplayButton(game, onReplay) {
  const button = element("button", "cup-replay");
  const icon = element("span", "", "↻");
  icon.setAttribute("aria-hidden", "true");
  button.append(icon, element("span", "replay-label", "Replay"));
  button.title = "Replay " + game.team1 + " vs " + game.team2;
  button.setAttribute("aria-label", button.title);
  button.onclick = () => onReplay(game.fixtureNumber, button);
  return button;
}

// Build cup players before Exhibition receives any teams or recordings.
// Each instance keeps its own clock, filters, report and accessible control IDs.
function createCupPlayer(onFinish, { viewer, prefix, titleId, backId }) {
  const copy = document.getElementById("exhibition-view").cloneNode(true);
  for (const node of copy.querySelectorAll(".change-team, .file-actions, #selection-error")) node.remove();
  const back = element("button", "gold-action", "Back to cup");
  back.id = backId;
  const actions = copy.querySelector("#actions");
  actions.replaceChildren();
  for (const attr of ["id", "aria-controls", "aria-labelledby"]) {
    for (const node of copy.querySelectorAll("[" + attr + "]")) {
      node.setAttribute(attr, prefix + node.getAttribute(attr));
    }
  }
  actions.append(back);
  const title = element("h2", "watch-title");
  title.id = titleId;
  copy.querySelector(".pitch").prepend(title);
  viewer.append(...copy.children);
  return createMatchView(playing => {
    if (!playing) onFinish();
  }, prefix);
}

function matchOutcome(match, seekers, knockout) {
  const { team1, team2, team1_score: left, team2_score: right, snitch_catcher: catcher } = match;
  const winner = left === right ? null : (left > right ? team1 : team2);
  const outcome = winner ? winner + " wins" : "Draw";
  if (!catcher) return outcome + " · Time expired";
  if (knockout && !winner) {
    return catcher + (knockout === "final" ? " wins the World Cup" : " advances") + " on the Snitch tiebreak";
  }
  const seeker = seekers.get(catcher);
  if (catcher === winner) {
    return seeker ? outcome + " · " + seeker + " caught the Snitch" : winner + " catches the Snitch and wins";
  }
  return outcome + " · " + (seeker ? seeker + " caught the Snitch for " + catcher : catcher + " caught the Snitch");
}

// Keep the most recent play visible with its commentary. Only one element moves.
function createPlayFeedback(get) {
  const score = get("score");
  const cue = element("span", "play-cue");
  cue.setAttribute("aria-hidden", "true");
  const labels = {
    goal: "Goal +10",
    save: "Save",
    penalty_scored: "Penalty +10",
    penalty_saved: "Penalty save",
    snitch_caught: "Snitch +150",
  };
  let motion;

  function settle() {
    motion?.cancel();
    motion = null;
  }

  function clear() {
    settle();
    cue.remove();
    score.querySelector(".scored")?.classList.remove("scored");
  }

  function show([left, right], event, team1, timed) {
    clear();
    // Keep the score in place for saves and breaks.
    if (score.textContent !== left + " – " + right || !score.children.length) {
      score.replaceChildren(element("span", "", left), " – ", element("span", "", right));
    }
    if (!event || !labels[event.type]) return;

    // Saved penalties identify the shooter. Ordinary saves identify the defender.
    const home = (event.team === team1) !== (event.type === "penalty_saved");
    cue.dataset.play = event.type;
    cue.textContent = labels[event.type];
    get(home ? "home-badge" : "away-badge").parentElement.append(cue);
    const target = event.points ? score.children[home ? 0 : 1] : cue;
    if (event.points) target.classList.add("scored");
    if (timed && !document.hidden && document.documentElement.dataset.motion === "standard") {
      motion = target.animate([{ transform: "translateY(3px)" }, { transform: "translateY(0)" }],
        { duration: 300, easing: "ease-out" });
    }
  }

  document.addEventListener("reducemotion", settle);
  return { show, clear, settle };
}

const weatherIcons = {
  Sunny: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  Cloudy: "M6 19a4.5 4.5 0 0 1-.7-9A6.5 6.5 0 0 1 18 10a4.5 4.5 0 0 1 0 9Z",
  Rainy: "M5 15a3.5 3.5 0 0 1 .5-7A6 6 0 0 1 17 7a4 4 0 0 1 2 8M9 14l-2 4m6-2-2 5m6-7-2 4",
  Windy: "M3 8h9a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2.5-2.5M5 16h9a3 3 0 1 1-3 3",
  Foggy: "M3 6h12m3 0h3M6 10h13M2 14h6m3 0h11M5 18h13",
};

function createMatchView(setPlaying, prefix = "") {
  const get = id => document.getElementById(prefix + id);
  const exhibition = !prefix;
  const page = document.getElementById(exhibition ? "exhibition-view" : "cups-view");
  const views = get("views").querySelectorAll("button");
  const filter = get("filter");
  const weather = get("weather");
  const pitch = weather.closest(".pitch");
  const playback = new MatchPlayback(showFrame, finish);
  const feedback = createPlayFeedback(get);
  const update = document.getElementById("match-update");
  const seekers = new Map();
  let currentMatch;
  let replaying = false;
  let knockout = null;

  function showView(id) {
    for (const button of views) {
      const panel = document.getElementById(button.getAttribute("aria-controls"));
      panel.hidden = panel.id !== prefix + id;
      button.setAttribute("aria-pressed", String(!panel.hidden));
    }
    if (id === "overview") followHighlights();
  }

  function roster(team, side) {
    const card = element("article", "card roster " + side);
    const heading = element("div", "card-heading");
    heading.append(element("h3", "team-name", team.name), teamRatingLabel(team.players));
    if (exhibition) {
      const edit = element("button", "edit-lineup", "Edit lineup");
      edit.dataset.side = side;
      edit.setAttribute("aria-label", "Edit lineup for " + team.name);
      edit.setAttribute("aria-haspopup", "dialog");
      edit.setAttribute("aria-controls", "lineup-editor");
      heading.append(edit);
    }
    card.append(heading, playerList(team));
    return card;
  }

  function showTeam(side, team, catalogue) {
    const identity = teamIdentity(team, catalogue);
    // Imported rosters can put the Seeker in any of the seven slots.
    const seeker = team.players.find(player => player.role === "Seeker");
    if (seeker && !/^seeker( 1)?$/i.test(seeker.name)) seekers.set(team.name, seeker.name);
    get(side).textContent = team.name;
    showBadge(get(side + "-badge"), identity);
  }

  function showWeather(description) {
    // Both live and archived recordings store the weather in the first factor.
    const name = /^Weather: ([A-Za-z]+)(?: \(|$)/.exec(description)?.[1];
    weather.hidden = !Object.hasOwn(weatherIcons, name);
    if (weather.hidden) {
      delete pitch.dataset.weather;
      weather.querySelector("span").textContent = "";
      weather.querySelector("path").removeAttribute("d");
      return;
    }
    pitch.dataset.weather = name;
    weather.querySelector("path").setAttribute("d", weatherIcons[name]);
    weather.querySelector("span").textContent = name;
  }

  function clear() {
    playback.stop();
    feedback.clear();
    if (!pitch.closest("[hidden]")) update.textContent = "";
    showWeather();
    currentMatch = null;
    seekers.clear();
    for (const id of ["home", "away", "phase", "score", "outcome", "rosters", "stats", "events", "factors"]) {
      get(id).replaceChildren();
    }
    for (const id of ["home-badge", "away-badge"]) {
      const badge = get(id);
      badge.onerror = null;
      badge.removeAttribute("src");
    }
  }

  function prepare([home, away], catalogue) {
    clear();
    showTeam("home", home, catalogue);
    showTeam("away", away, catalogue);
    get("phase").textContent = exhibition ? "Exhibition match" : "";
    get("score").textContent = "vs";
    get("score").classList.add("versus");
    get("outcome").hidden = true;
    get("actions").hidden = false;
    get("playback").hidden = true;
    if (exhibition) {
      get("replay").hidden = true;
      get("simulate").querySelector("b").textContent = "Simulate match";
    }
    get("rosters").replaceChildren(roster(home, "home"), roster(away, "away"));
    get("views").hidden = true;
    showView("lineups");
  }

  function renderStats(match) {
    const names = element("div", "stat-labels");
    names.append(element("strong", "home", match.team1), element("strong", "away", match.team2));
    const stats = get("stats");
    stats.replaceChildren(names);
    for (const [key, label] of [
      ["attacks", "Attacks"], ["goals", "Goals"], ["saves", "Saves"],
      ["penalties_awarded", "Penalties awarded"], ["penalties_scored", "Penalties scored"],
    ]) {
      const left = match.team1_stats[key];
      const right = match.team2_stats[key];
      const row = element("div", "stat");
      const values = element("div", "stat-labels");
      values.append(element("strong", "", left), element("span", "", label), element("strong", "", right));
      const bar = element("div", "comparison");
      for (const [side, value] of [["home", left], ["away", right]]) {
        const part = element("span", side);
        part.style.flexGrow = value;
        bar.append(part);
      }
      row.append(values, bar);
      stats.append(row);
    }
    stats.append(element("p", "note", "Goals and saves exclude penalties."));
  }

  const filters = {
    all: () => true,
    points: event => event.points > 0,
    saves: event => ["save", "penalty_saved"].includes(event.type),
    other: event => ["weather_timeout", "strategic_timeout", "referee_bias"].includes(event.type),
  };

  function eventRow(event) {
    const row = element("li", "event " + event.type);
    const side = event.team === currentMatch.team1 ? "home" : "away";
    let text = event.description;
    if (event.type === "goal") text = event.team + " scores a goal!";
    if (event.type === "penalty_scored") text = event.team + " scores a penalty through " + event.details.chaser + ".";
    if (event.type === "snitch_caught" && seekers.has(event.team)) {
      text = seekers.get(event.team) + " catches the Snitch for " + event.team + "! (+150 points)";
    }
    row.append(element("strong", "minute", event.minute + "′"),
      element("span", "event-text", text));
    if (event.points) {
      row.append(element("strong", "event-score " + side, event.score.join(" – ")));
    }
    return row;
  }

  function followHighlights() {
    const list = get("events");
    list.scrollTop = list.scrollHeight;
  }

  function renderEvents() {
    const list = get("events");
    const rows = document.createDocumentFragment();
    const events = currentMatch.events.filter(filters[filter.value]);
    for (const event of events) rows.append(eventRow(event));
    if (!events.length) rows.append(element("li", "empty",
      playback.match ? "Waiting for events…" : "No matching events in this match."));
    list.replaceChildren(rows);
    followHighlights();
  }

  function renderConditions(factors) {
    // The engine reports these descriptions in apply_all_factors order.
    showWeather(factors[0]);
    const labels = ["Weather", "Weather effects", "Home crowd", "Away crowd", "Referee",
      "Brooms", "Injuries", "Bludgers", "Coaching"];
    const list = get("factors");
    list.replaceChildren();
    factors.forEach((description, i) => {
      const row = element("div", "condition");
      row.append(element("dt", "", labels[i] || "Match factor"), element("dd", "", description));
      list.append(row);
    });
  }

  function play(match, replay = false, knockoutStage = null) {
    // Keep the fixture locked even when paused or watching a recording.
    setPlaying(true);
    replaying = replay;
    knockout = knockoutStage;
    get("actions").hidden = true;
    get("playback").hidden = false;
    get("views").hidden = false;
    get("outcome").hidden = false;
    get("score").classList.remove("versus");
    filter.value = "all";
    renderConditions(match.random_factors);
    showView("overview");
    playback.start(match);
    // The worker may finish after the visitor has switched pages.
    if (page.hidden) playback.setPaused(true);
    else get("pause").focus();
  }

  // One announcement per play. At fast speeds wait for a manual step, pause
  // or full time instead of queuing commentary faster than it can be read.
  function announce(message, score) {
    if (pitch.closest("[hidden]")) return;
    if (score) {
      if (!/[.!?]$/.test(message)) message += ".";
      message += " " + currentMatch.team1 + " " + score[0] + ", " + currentMatch.team2 + " " + score[1] + ".";
    }
    update.textContent = message;
  }

  function showFrame(frame, event, timed) {
    const paused = playback.paused;
    if (paused) feedback.settle();
    const phase = paused ? "Paused" : replaying ? "Replay" : "Live";
    get("phase").textContent = phase + " · " + frame.minute + " min";
    get("pause").classList.toggle("paused", paused);
    get("pause").querySelector("b").textContent = paused ? "Resume" : "Pause";
    if (currentMatch !== frame) {
      currentMatch = frame;
      feedback.show([0, 0]);
      get("outcome").textContent = "The match begins";
      announce(phase + ". " + frame.team1 + " versus " + frame.team2 + ".");
      renderStats(frame);
      renderEvents();
    } else if (paused && !event) {
      announce(get("phase").textContent + ".", frame.events.at(-1)?.score || [0, 0]);
    }
    if (event) showEvent(event, timed);
  }

  function describePlay(event) {
    if (!event) return "The match begins";
    if (event.type === "penalty_scored") return event.details.chaser + " scores a penalty for " + event.team + "!";
    if (event.type === "penalty_saved") return event.details.keeper + " saves " + event.team + "’s penalty";
    const commentary = {
      goal: event.team + " scores!",
      save: event.team + " makes a save",
      strategic_timeout: event.team + " calls a timeout",
      weather_timeout: "Weather break · " + event.details.duration + " min",
      referee_bias: "Referee decision favors " + event.team,
    };
    return commentary[event.type] || event.description;
  }

  function showEvent(event, timed) {
    feedback.show(event.score, event, currentMatch.team1, timed && playback.speed <= 2);
    get("outcome").textContent = describePlay(event);
    if (!timed || playback.speed <= 1) {
      announce("Minute " + event.minute + ". " + get("outcome").textContent,
        event.points || !timed ? event.score : null);
    }
    renderStats(currentMatch);
    if (filters[filter.value](event)) {
      const list = get("events");
      list.querySelector(".empty")?.remove();
      list.append(eventRow(event));
      followHighlights();
    }
  }

  function finish(match, timed) {
    currentMatch = match;
    const moveFocus = get("playback").contains(document.activeElement);
    get("playback").hidden = true;
    get("actions").hidden = false;
    if (exhibition) get("replay").hidden = false;
    get("phase").textContent = "Full time · " + match.duration + " min";
    feedback.show([match.team1_score, match.team2_score], match.events.at(-1), match.team1, timed && playback.speed <= 2);
    get("outcome").textContent = matchOutcome(match, seekers, knockout);
    get("outcome").hidden = false;
    if (exhibition) get("simulate").querySelector("b").textContent = "Rematch";
    renderStats(match);
    renderEvents();
    announce(get("phase").textContent + ". " + get("outcome").textContent, [match.team1_score, match.team2_score]);
    setPlaying(false);
    if (moveFocus && exhibition) get("replay").focus();
  }

  get("pause").addEventListener("click", () => playback.togglePause());
  get("speed").addEventListener("change", event => {
    feedback.settle();
    playback.setSpeed(Number(event.target.value));
  });
  get("next").addEventListener("click", () => {
    if (!playback.nextHighlight(filters[filter.value])) {
      feedback.settle();
      get("outcome").textContent = "No more highlights match this filter.";
      announce(get("outcome").textContent);
    }
  });
  get("skip").addEventListener("click", () => playback.finish());
  if (exhibition) get("replay").addEventListener("click", () => play(currentMatch, true));
  filter.addEventListener("change", () => {
    if (playback.match) get("outcome").textContent = describePlay(currentMatch.events.at(-1));
    renderEvents();
  });
  window.addEventListener("resize", followHighlights);
  views.forEach(button => button.addEventListener("click", () => showView(button.getAttribute("aria-controls").slice(prefix.length))));
  return { prepare, play, pause: () => playback.setPaused(true), stop: clear };
}
