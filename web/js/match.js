"use strict";

const matchView = (() => {
  const get = id => document.getElementById(id);
  const views = get("views").querySelectorAll("button");
  const filter = get("filter");
  let currentMatch;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function showView(id) {
    for (const button of views) {
      const panel = get(button.getAttribute("aria-controls"));
      panel.hidden = panel.id !== id;
      button.setAttribute("aria-pressed", String(!panel.hidden));
    }
  }

  function roster(team, side) {
    const card = element("article", "card roster " + side);
    const heading = element("div", "card-heading");
    const average = team.players.reduce((sum, p) => sum + p.skill, 0) / team.players.length;
    heading.append(element("h3", "team-name", team.name),
      element("span", "average", "Avg. skill " + average.toFixed(1)));
    const list = element("ul", "players");
    for (const player of team.players) {
      const row = element("li", "player");
      const name = element("span", "player-name", player.name);
      if (!player.name.toLowerCase().startsWith(player.role.toLowerCase())) {
        name.append(element("small", "", player.role));
      }
      const meter = element("span", "meter");
      meter.style.setProperty("--skill", player.skill * 10 + "%");
      row.append(name, meter, element("strong", "rating", player.skill));
      list.append(row);
    }
    card.append(heading, list);
    return card;
  }

  function prepare([home, away]) {
    currentMatch = null;
    get("home").textContent = home.name;
    get("away").textContent = away.name;
    get("phase").textContent = "Exhibition match";
    get("score").textContent = "vs";
    get("outcome").hidden = true;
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

  function renderEvents() {
    const list = get("events");
    const rows = document.createDocumentFragment();
    const events = currentMatch.events.filter(filters[filter.value]).reverse();
    for (const event of events) {
      const row = element("li", "event " + event.type);
      const side = event.team === currentMatch.team1 ? "home" : "away";
      let text = event.description;
      if (event.type === "goal") text = event.team + " scores a goal!";
      if (event.type === "penalty_scored") text = event.team + " scores a penalty through " + event.details.chaser + ".";
      row.append(element("strong", "minute", event.minute + "′"),
        element("span", "event-text", text));
      if (event.points) {
        row.append(element("strong", "event-score " + side, event.score.join(" – ")));
      }
      rows.append(row);
    }
    if (!events.length) rows.append(element("li", "empty", "No matching events in this match."));
    list.replaceChildren(rows);
    list.scrollTop = 0;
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

  function finish(match) {
    currentMatch = match;
    const { team1, team2, team1_score: left, team2_score: right } = match;
    get("phase").textContent = "Full time · " + match.duration + " min";
    get("score").textContent = left + " – " + right;
    const winner = left === right ? null : (left > right ? team1 : team2);
    const outcome = winner ? winner + " wins" : "Draw";
    const catchText = match.snitch_catcher ? match.snitch_catcher + " caught the Snitch" : "Time expired";
    get("outcome").textContent = winner && winner === match.snitch_catcher
      ? winner + " catches the Snitch and wins"
      : outcome + " · " + catchText;
    get("outcome").hidden = false;
    get("simulate").querySelector("b").textContent = "Simulate again";
    filter.value = "all";
    renderStats(match);
    renderEvents();
    renderConditions(match.random_factors);
    get("views").hidden = false;
    showView("overview");
  }

  filter.addEventListener("change", renderEvents);
  views.forEach(button => button.addEventListener("click", () => showView(button.getAttribute("aria-controls"))));
  get("rules").addEventListener("click", () => document.querySelector("dialog").showModal());
  return { prepare, finish };
})();
