"use strict";

const neutralBadge = "assets/neutral.svg";
const completeShields = new Map([
  ["country:DNK", "assets/denmark.svg"],
  ["country:KOR", "assets/korea.svg"],
]);

// Only catalogue IDs can select a file. Never build paths from roster names.
function badgeFor(id) {
  if (completeShields.has(id)) return completeShields.get(id);
  if (/^country:[A-Z]{3}$/.test(id)) return "assets/flags/" + id.slice(8) + ".svg";
  if (/^house:[a-z]+$/.test(id)) return "assets/houses/" + id.slice(6) + ".svg";
  return neutralBadge;
}

function teamIdentity(team, catalogue) {
  // Saved rosters predate catalogue IDs. An explicit null means a custom team.
  const entry = team.catalogueId === undefined
    ? catalogue.find(item => item.name === team.name)
    : catalogue.find(item => item.id === team.catalogueId);
  const id = entry?.id ?? null;
  return { id, badge: badgeFor(id) };
}

function showBadge(image, identity) {
  const frame = image.parentElement;
  frame.classList.toggle("framed", !completeShields.has(identity.id));
  image.onerror = () => {
    image.onerror = null;
    if (identity.badge === neutralBadge) return;
    frame.classList.add("framed");
    image.src = neutralBadge;
  };
  image.src = identity.badge;
}
