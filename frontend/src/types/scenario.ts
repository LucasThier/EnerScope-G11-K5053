import type { ReadinessIssue } from './scenarioConfiguration';

/** Where a scenario's latest simulation stands (the same values the comparison API uses). */
export type ScenarioStatus = 'UP_TO_DATE' | 'OUTDATED' | 'NEVER_SIMULATED' | 'SIMULATING';

/**
 * A scenario of a version: its economic and simulation configuration (the version is the physical base).
 * `/projects/{p}/versions/{v}/scenarios` and `/projects/{p}/scenarios/{s}`.
 */
export interface ScenarioSummary {
  id: string;
  versionId: string;
  name: string;
  /** The scenario the old version-level routes act on. */
  defaultScenario: boolean;
  configured: boolean;
  draftPending: boolean;
  status: ScenarioStatus;
  latestEvaluatedAt: string | null;
  createdAt: string;
  lastModified: string;
  /**
   * The CONFIGURATION can be simulated now (no ERROR in `readinessErrors`). Independent of `status`, which is the state
   * of the latest SIMULATION: a scenario can be «Al día» and not ready. Optional for responses that predate it.
   */
  ready?: boolean;
  /** What blocks the simulation (severity ERROR). */
  readinessErrors?: ReadinessIssue[];
  /** What does not block it but is worth noticing (severity WARNING). */
  readinessWarnings?: ReadinessIssue[];
}
