/**
 * Extracts the string-literal members of `export type SpeciesId = ...` from
 * packages/pixel-engine/src/types.ts. Works for one-line and multi-line unions
 * so the desktop bundle follows whatever species set the engine ships.
 */
export function extractSpeciesIds(typesSource) {
  if (typeof typesSource !== "string") return [];
  const match = typesSource.match(/export\s+type\s+SpeciesId\s*=([\s\S]*?);/);
  if (!match) return [];
  const body = match[1].replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const ids = [];
  for (const m of body.matchAll(/["']([a-z0-9_-]+)["']/gi)) {
    if (!ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}
