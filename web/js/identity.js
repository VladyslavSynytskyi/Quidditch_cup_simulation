"use strict";

// Only known catalogue IDs can select a bundled image.
const teamBadges = new Map([
  ["country:DNK", "assets/denmark.svg"],
  ["country:KOR", "assets/korea.svg"],
]);

function teamIdentity(team, catalogue) {
  // Saved rosters predate catalogue IDs. An explicit null means a custom team.
  const entry = team.catalogueId === undefined
    ? catalogue.find(item => item.name === team.name)
    : catalogue.find(item => item.id === team.catalogueId);
  return {
    id: entry?.id ?? null,
    badge: teamBadges.get(entry?.id) ?? "assets/cup.svg",
  };
}
