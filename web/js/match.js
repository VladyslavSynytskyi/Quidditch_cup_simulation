"use strict";

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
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

function createMatchView(setBusy) {
  const get = id => document.getElementById(id);
  const views = get("views").querySelectorAll("button");
  const filter = get("filter");
  const playback = new MatchPlayback(showFrame, finish);
  const seekers = new Map();
  let currentMatch;
  let replaying = false;

  function showView(id) {
    for (const button of views) {
      const panel = get(button.getAttribute("aria-controls"));
      panel.hidden = panel.id !== id;
      button.setAttribute("aria-pressed", String(!panel.hidden));
    }
    if (id === "overview") followHighlights();
  }

  function roster(team, side) {
    const card = element("article", "card roster " + side);
    const heading = element("div", "card-heading");
    const average = team.players.reduce((sum, p) => sum + p.skill, 0) / team.players.length;
    const edit = element("button", "edit-lineup", "Edit lineup");
    edit.dataset.side = side;
    edit.setAttribute("aria-label", "Edit lineup for " + team.name);
    edit.setAttribute("aria-haspopup", "dialog");
    edit.setAttribute("aria-controls", "lineup-editor");
    heading.append(element("h3", "team-name", team.name),
      element("span", "average", "Avg. skill " + average.toFixed(1)), edit);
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

  function prepare([home, away], catalogue) {
    playback.stop();
    currentMatch = null;
    seekers.clear();
    showTeam("home", home, catalogue);
    showTeam("away", away, catalogue);
    get("phase").textContent = "Exhibition match";
    get("score").textContent = "vs";
    get("score").classList.add("versus");
    get("outcome").hidden = true;
    get("outcome").textContent = "";
    for (const id of ["stats", "events", "factors"]) get(id).replaceChildren();
    get("actions").hidden = false;
    get("playback").hidden = true;
    get("replay").hidden = true;
    get("simulate").querySelector("b").textContent = "Simulate match";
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

  function play(match, replay = false) {
    // Keep the fixture locked even when paused or watching a recording.
    setBusy(true);
    replaying = replay;
    get("actions").hidden = true;
    get("playback").hidden = false;
    get("views").hidden = false;
    get("outcome").hidden = false;
    get("score").classList.remove("versus");
    filter.value = "all";
    renderConditions(match.random_factors);
    showView("overview");
    playback.start(match);
    // The worker may finish after the visitor has switched to Teams.
    if (get("exhibition-view").hidden) playback.setPaused(true);
    else get("pause").focus({ preventScroll: true });
  }

  function showFrame(frame, event) {
    const paused = playback.paused;
    const phase = paused ? "Paused" : replaying ? "Replay" : "Live";
    get("phase").textContent = phase + " · " + frame.minute + " min";
    get("pause").classList.toggle("paused", paused);
    get("pause").querySelector("b").textContent = paused ? "Resume" : "Pause";
    if (currentMatch !== frame) {
      currentMatch = frame;
      get("score").textContent = "0 – 0";
      get("outcome").textContent = "The match begins";
      renderStats(frame);
      renderEvents();
    }
    if (event) showEvent(event);
  }

  function describePlay(event) {
    if (!event) return "The match begins";
    if (event.type === "penalty_scored") return event.details.chaser + " scores a penalty for " + event.team + "! +10";
    if (event.type === "penalty_saved") return event.details.keeper + " saves " + event.team + "’s penalty";
    const commentary = {
      goal: event.team + " scores! +10",
      save: event.team + " makes a save",
      strategic_timeout: event.team + " calls a timeout",
      weather_timeout: "Weather break · " + event.details.duration + " min",
      referee_bias: "Referee decision favors " + event.team,
    };
    return commentary[event.type] || event.description;
  }

  function showEvent(event) {
    const score = event.score.join(" – ");
    if (get("score").textContent !== score) get("score").textContent = score;
    get("outcome").textContent = describePlay(event);
    renderStats(currentMatch);
    if (filters[filter.value](event)) {
      const list = get("events");
      list.querySelector(".empty")?.remove();
      list.append(eventRow(event));
      followHighlights();
    }
  }

  function finish(match) {
    currentMatch = match;
    const moveFocus = get("playback").contains(document.activeElement);
    get("playback").hidden = true;
    get("actions").hidden = false;
    get("replay").hidden = false;
    setBusy(false);
    const { team1, team2, team1_score: left, team2_score: right } = match;
    get("phase").textContent = "Full time · " + match.duration + " min";
    get("score").textContent = left + " – " + right;
    const winner = left === right ? null : (left > right ? team1 : team2);
    const outcome = winner ? winner + " wins" : "Draw";
    const catcher = match.snitch_catcher;
    const seeker = seekers.get(catcher);
    let result = outcome + " · Time expired";
    if (catcher && catcher === winner) {
      result = seeker ? outcome + " · " + seeker + " caught the Snitch" : winner + " catches the Snitch and wins";
    } else if (catcher) {
      result = outcome + " · " + (seeker ? seeker + " caught the Snitch for " + catcher : catcher + " caught the Snitch");
    }
    get("outcome").textContent = result;
    get("outcome").hidden = false;
    get("simulate").querySelector("b").textContent = "Rematch";
    renderStats(match);
    renderEvents();
    if (moveFocus) get("replay").focus({ preventScroll: true });
  }

  get("pause").addEventListener("click", () => playback.togglePause());
  get("speed").addEventListener("change", event => playback.setSpeed(Number(event.target.value)));
  get("next").addEventListener("click", () => {
    if (!playback.nextHighlight(filters[filter.value])) {
      get("outcome").textContent = "No more highlights match this filter.";
    }
  });
  get("skip").addEventListener("click", () => playback.finish());
  get("replay").addEventListener("click", () => play(currentMatch, true));
  filter.addEventListener("change", () => {
    if (playback.match) get("outcome").textContent = describePlay(currentMatch.events.at(-1));
    renderEvents();
  });
  window.addEventListener("resize", followHighlights);
  views.forEach(button => button.addEventListener("click", () => showView(button.getAttribute("aria-controls"))));
  get("rules").addEventListener("click", () => get("rules-dialog").showModal());
  return { prepare, play, pause: () => playback.setPaused(true), stop: () => playback.stop() };
}
