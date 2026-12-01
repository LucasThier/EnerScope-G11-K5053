import type { EconomicConfiguration } from './economics';
import type { EconomicDraft } from '../utils/economicDraft';
export type OperationalValue = string | number | null | { type: string; a: string | number; b?: string | number };
export interface OperationalNode {
 id: string; identity: string; name: string; type: string;
 fields: { name: string; type: string }[];
 values: Record<string, OperationalValue>;
}
export type ScenarioEditor = { mode: 'simple'; value: EconomicDraft } | { mode: 'advanced'; value: EconomicConfiguration };
export interface ScenarioSave {
 token: string; sourceToken: string; editor: ScenarioEditor; configuration: EconomicConfiguration | null;
 operations: Record<string, Record<string, OperationalValue>>;
}
export interface ScenarioConfiguration {
 connections?: { plantId: string; consumptionId: string }[];
 token: string; sourceToken: string; configuration: EconomicConfiguration | null;
 nodes: OperationalNode[]; draft: ScenarioSave | null;
 legacyDraft: { schemaVersion: number; draft: EconomicDraft } | null;
 /** The blocking messages of the last save (kept for older clients); `missing` has them with section and path. */
 errors: string[];
 /** Every item the last save reported: an ERROR of the configuration keeps it as the draft; WARNINGs and node items (`fixIn: NODE`) publish it. */
 missing?: ReadinessIssue[];
 /** A stored draft carries node values that are no longer applied from a scenario (they belong to the version). */
 draftOperationsIgnored?: boolean;
}
export interface ScenarioReadiness { versionId: string; ready: boolean; errors: string[]; missing?: ReadinessIssue[] }
/** One missing item (ReadinessIssue.java): ERROR blocks the simulation, WARNING only informs. */
export type ReadinessSeverity = 'ERROR' | 'WARNING';
export interface ReadinessIssue {
 /** The editor's section id: General, Inversion, Ingresos, Costos, Impuestos. */
 section: string;
 /** `wacc`, `rules.<id>.<field>`, `assets.<id>.<field>`, or a whole collection (`rules`, `assets`, `draft`, `configuration`). */
 path: string;
 message: string;
 severity: ReadinessSeverity;
 /**
  * Where it is corrected (always sent by the backend): CONFIGURATION, in this scenario's configuration (an ERROR keeps
  * the save as the draft), or NODE, on a node of the version (useful life, start-up date): it never keeps the save as a
  * draft, it blocks the simulation until the node is corrected. Absent on items the screen computes itself = CONFIGURATION.
  */
 fixIn?: ReadinessFixIn;
}
export type ReadinessFixIn = 'CONFIGURATION' | 'NODE';
