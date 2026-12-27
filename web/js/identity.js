"use strict";

const neutralBadge = "assets/neutral.svg";

// Only catalogue IDs can select a file. Never build paths from roster names.
function badgeFor(id) {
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
  return { id, badge: entry?.badge || badgeFor(id) };
}

function showBadge(image, identity) {
  image.onerror = () => {
    image.onerror = null;
    if (identity.badge === neutralBadge) return;
    image.src = neutralBadge;
  };
  image.src = identity.badge;
}
