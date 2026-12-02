/** The one wording of a data load: "Cargando <what>…" (`what` in plural and lower case), with the "…" character. */
export function loadingText(what: string): string {
  return `Cargando ${what}…`;
}
