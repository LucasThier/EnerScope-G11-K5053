import { translateBackendMessage } from '../api/errors';
import type { ComparableScenario } from '../types/comparison';
import { simulationKind } from './comparison';
import { formatDate } from './date';
import type { SimulableScenario } from './scenarioRules';

/** The rules of the Simulaciones index: every version with its scenarios, from the project's aggregated list. */

export const NEVER_SIMULATED_TEXT = 'Sin simulaciones';

/** The scenarios of one version, the default one first; the rest keep the order the API gave. */
export function versionRows(scenarios: ComparableScenario[], versionId: string): ComparableScenario[] {
  return scenarios.filter(s => s.versionId === versionId).sort((a, b) => Number(b.defaultScenario) - Number(a.defaultScenario));
}

/** The search of the index: by version name. */
export function filterVersions<T extends { name: string }>(versions: T[], query: string): T[] {
  const text = query.trim().toLocaleLowerCase('es');
  return text ? versions.filter(version => version.name.toLocaleLowerCase('es').includes(text)) : versions;
}

/** What the rule of «Simular» reads, so the reason is the same as in the version's own list. */
export function simulable(scenario: ComparableScenario): SimulableScenario {
  return {
    configured: scenario.configured, draftPending: scenario.draftPending, status: scenario.status, ready: scenario.ready,
    readinessErrors: scenario.readinessErrors.map(message => ({ message: translateBackendMessage(message) })),
  };
}

/** «29/11/2026 · 5 rondas», or «Sin simulaciones». */
export function lastSimulationText(scenario: Pick<ComparableScenario, 'latestEvaluatedAt' | 'mode' | 'rounds'>): string {
  if (!scenario.latestEvaluatedAt) return NEVER_SIMULATED_TEXT;
  const date = formatDate(scenario.latestEvaluatedAt);
  return scenario.mode ? `${date} · ${simulationKind(scenario.mode, scenario.rounds)}` : date;
}
