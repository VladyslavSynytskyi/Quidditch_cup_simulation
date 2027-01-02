"use strict";

const neutralBadge = "assets/neutral.svg";
const badgeVersion = new URL(document.currentScript.src).search;

function isCupLinked(entry) {
  return entry.houseLinked || entry.worldLinked;
}

function cupName(entry) {
  const house = entry.cupLocked ? entry.houseLocked : entry.houseLinked;
  const world = entry.cupLocked ? entry.worldLocked : entry.worldLinked;
  return house && world ? "House Cup and World Cup" : world ? "World Cup" : "House Cup";
}

function teamNameKey(name) {
  return name.trim().normalize("NFC").toLowerCase();
}

function mergeCatalogueEntry(catalogue, entry) {
  // Keep the object that linked drafts reference, including its current locks.
  const existing = catalogue.find(team => team.id === entry.id);
  if (existing) Object.assign(existing, entry);
  else catalogue.push(entry);
}

// Only catalogue IDs can select a file. Never build paths from roster names.
function badgeFor(id, override) {
  if (override?.startsWith("data:image/png;base64,")) return override;
  id = override || id;
  if (/^country:[A-Z]{3}$/.test(id)) return "assets/flags/" + id.slice(8) + ".svg";
  if (/^house:[a-z]+$/.test(id)) return "assets/houses/" + id.slice(6) + ".svg";
  return neutralBadge;
}

function teamEntry(team, catalogue) {
  // Saved rosters predate catalogue IDs. An explicit null means a custom team.
  return team.catalogueId === undefined
    ? catalogue.find(item => item.name === team.name)
    : catalogue.find(item => item.id === team.catalogueId);
}

function teamIdentity(team, catalogue) {
  const entry = teamEntry(team, catalogue);
  const id = entry?.id ?? null;
  return { id, badge: badgeFor(id, entry?.badge) };
}

function showBadge(image, identity) {
  image.onerror = () => {
    image.onerror = null;
    if (identity.badge === neutralBadge) return;
    image.src = neutralBadge + badgeVersion;
  };
  image.src = identity.badge.startsWith("data:") ? identity.badge : identity.badge + badgeVersion;
}

// The directory and match picker share the same search order and badge labels.
function searchTeams(catalogue, kind, text) {
  const query = text.trim().toLowerCase();
  const code = "country:" + query.toUpperCase();
  const matches = catalogue.filter(entry =>
    (kind === "all" || kind === (entry.players ? "mine" : entry.kind)) &&
    (entry.name.toLowerCase().includes(query) || entry.id === code));
  // Put exact codes first even when they occur in other names (e.g. CAN).
  const exact = matches.findIndex(entry => entry.id === code || entry.name.toLowerCase() === query);
  if (exact > 0) matches.unshift(matches.splice(exact, 1)[0]);
  return { matches, hasExact: exact >= 0 };
}

const teamRatingHint = "Team rating (10–100) adds all seven skills, counting the Seeker four times.";

function teamRating(players) {
  return players.reduce((total, player) =>
    total + player.skill * (player.role === "Seeker" ? 4 : 1), 0);
}

function appendTeamLabel(container, entry, status) {
  const badge = document.createElement("span");
  badge.className = "badge";
  const image = new Image();
  image.alt = "";
  image.loading = "lazy";
  badge.append(image);
  showBadge(image, { badge: badgeFor(entry.id, entry.badge) });
  const label = document.createElement("span");
  label.textContent = entry.name;
  const detail = document.createElement("small");
  const category = entry.players
    ? "My Teams · Rating " + teamRating(entry.players)
    : entry.continent || "House";
  detail.textContent = status || category;
  if (entry.players && !status) detail.title = teamRatingHint;
  label.append(detail);
  container.append(badge, label);
}
