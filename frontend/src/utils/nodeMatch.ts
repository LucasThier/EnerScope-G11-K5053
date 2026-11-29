/**
 * When two nodes count as "the same" for the import's duplicate warning and the canvas's fallback grid: the same
 * backend `type.nodeType` and the same name once surrounding spaces are dropped, inner runs of spaces collapsed to
 * one and case ignored. «  Planta  de tratamiento 1 » and «planta de tratamiento 1» are the same name.
 */
export function normalizeNodeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-AR');
}

/** The key two nodes share when they have the same normalized name and the same `type.nodeType`. */
export function nodeMatchKey(name: string, nodeType: string): string {
  return `${nodeType}|${normalizeNodeName(name)}`;
}
