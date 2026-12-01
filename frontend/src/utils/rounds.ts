/** «1 ronda», «5 rondas»: the one place that writes a number of simulation rounds. */
export function roundsLabel(rounds: number): string {
  return `${rounds} ${rounds === 1 ? 'ronda' : 'rondas'}`;
}
