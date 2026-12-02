import type { Diagram, Vertical } from '../types/diagram';
import type { ProjectAccess, VersionAccess } from '../types/versionAccess';
import { VERTICAL_LABELS } from '../components/editor/nodeCatalog';
import type { ScenarioSummary } from '../types/scenario';
import { describeCsvImportError, type DuplicateNodesConflict } from '../api/errors';
import { findVersionAccess } from './versionAccessRules';
import { versionOperationPath, versionScenariosPath } from './scenarioRoutes';
import { nodeMatchKey, normalizeNodeName } from './nodeMatch';

/**
 * Client side of the node CSV importer (`POST /version/{id}/nodes/import`). The importer ADDS nodes to a version that
 * already exists: it never updates or replaces nodes, and it replaces the economic configuration of the version's
 * default scenario when the file has a SCENARIO row. Everything here is pure; the real validation is the backend's.
 * See docs/importador-csv-nodos.md for the file format.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_DATA_ROWS = 10_000;

/** `nodeKind` → the vertical whose editors may create that kind (docs/importador-csv-nodos.md). */
export const NODE_KIND_VERTICAL: Record<string, Vertical> = {
  WELL: 'EXTRACTION',
  GATHERING_NETWORK: 'EXTRACTION',
  TREATMENT_PLANT: 'EXTRACTION',
  PIPELINE: 'TRANSPORTATION',
  PIPELINE_CONNECTION: 'TRANSPORTATION',
  COMPRESSING_PLANT: 'TRANSPORTATION',
  GROUND_BASED_LIQUEFACTION_PLANT: 'LIQUEFACTION',
  FLNG_UNIT: 'LIQUEFACTION',
  LNG_CARRIER: 'EXPORT',
  SEAPORT_TERMINAL: 'EXPORT',
  INDUSTRIAL_CONSUMPTION: 'INTERNAL_CONSUMPTION',
  INTERNAL_CONSUMPTION: 'INTERNAL_CONSUMPTION',
};

export type StructuralRole = 'GENERATOR' | 'INTERMEDIATE' | 'SINK';

export interface NodeTypeRule {
  vertical: Vertical;
  role: StructuralRole;
  /** The exact `type.nodeType` the backend expects: the spelling of `NodeTypeEnum`, which is not always `nodeKind`'s. */
  nodeType: string;
}

/**
 * What `type` must say for each `nodeKind`, copied from `NodeTypeEnum` (backend): the vertical and the structural role
 * are derived from the node type, never chosen. `nodeType` keeps the enum's own spelling, which differs from
 * `nodeKind` for three kinds (`PIPELINE_CONECTION`, `GROUND_LIQUEFACTION_PLANT`, `LNG_CAMER`).
 * `NODE_KIND_VERTICAL` above must give the same vertical for every kind (a test checks it).
 */
export const NODE_TYPE_RULES: Record<string, NodeTypeRule> = {
  WELL: { vertical: 'EXTRACTION', role: 'GENERATOR', nodeType: 'WELL' },
  GATHERING_NETWORK: { vertical: 'EXTRACTION', role: 'INTERMEDIATE', nodeType: 'GATHERING_NETWORK' },
  TREATMENT_PLANT: { vertical: 'EXTRACTION', role: 'INTERMEDIATE', nodeType: 'TREATMENT_PLANT' },
  PIPELINE: { vertical: 'TRANSPORTATION', role: 'INTERMEDIATE', nodeType: 'PIPELINE' },
  PIPELINE_CONNECTION: { vertical: 'TRANSPORTATION', role: 'INTERMEDIATE', nodeType: 'PIPELINE_CONECTION' },
  COMPRESSING_PLANT: { vertical: 'TRANSPORTATION', role: 'INTERMEDIATE', nodeType: 'COMPRESSING_PLANT' },
  GROUND_BASED_LIQUEFACTION_PLANT: { vertical: 'LIQUEFACTION', role: 'INTERMEDIATE', nodeType: 'GROUND_LIQUEFACTION_PLANT' },
  FLNG_UNIT: { vertical: 'LIQUEFACTION', role: 'INTERMEDIATE', nodeType: 'FLNG_UNIT' },
  LNG_CARRIER: { vertical: 'EXPORT', role: 'SINK', nodeType: 'LNG_CAMER' },
  SEAPORT_TERMINAL: { vertical: 'EXPORT', role: 'SINK', nodeType: 'SEAPORT_TERMINAL' },
  INTERNAL_CONSUMPTION: { vertical: 'INTERNAL_CONSUMPTION', role: 'SINK', nodeType: 'INTERNAL_CONSUMPTION' },
  INDUSTRIAL_CONSUMPTION: { vertical: 'INTERNAL_CONSUMPTION', role: 'SINK', nodeType: 'INDUSTRIAL_CONSUMPTION' },
};

const RECORD_TYPES = ['NODE', 'CONNECTION', 'SCENARIO'];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// --- parsing ----------------------------------------------------------------------------------------------------

export interface ParsedRecords {
  /** Non-empty records, the header first; a record is numbered by its position (header = 1). */
  records: string[][];
  error: string | null;
}

/**
 * Reads CSV like the backend does (`CsvUtil.parseStrict`): comma separated, quotes with `""` as the escape, fields
 * trimmed, fully empty lines skipped, malformed quoting rejected. A leading BOM is dropped.
 */
export function parseCsvRecords(raw: string): ParsedRecords {
  const text = raw.startsWith('﻿') ? raw.slice(1) : raw;
  const records: string[][] = [];
  let current: string[] = [];
  let field = '';
  let inQuotes = false;
  let closedQuote = false;

  const endField = () => {
    current.push(field.trim());
    field = '';
  };
  const endRecord = () => {
    endField();
    if (!current.every((value) => value === '')) {
      records.push(current);
    }
    current = [];
    closedQuote = false;
  };
  const fail = (error: string): ParsedRecords => ({ records, error });

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
      continue;
    }
    const lineBreak = char === '\n' || char === '\r';
    if (lineBreak && char === '\r' && text[i + 1] === '\n') {
      i += 1;
    }
    if (closedQuote) {
      if (char === ',') {
        endField();
        closedQuote = false;
      } else if (lineBreak) {
        endRecord();
      } else if (char.trim() !== '') {
        return fail('Hay texto después de unas comillas de cierre. Revisá las comillas del archivo.');
      }
      continue;
    }
    if (char === '"') {
      if (field.trim() !== '') {
        return fail('Hay unas comillas dentro de un campo que no está entre comillas.');
      }
      field = '';
      inQuotes = true;
    } else if (char === ',') {
      endField();
    } else if (lineBreak) {
      endRecord();
    } else {
      field += char;
    }
  }
  if (inQuotes) {
    return fail('Hay un campo entre comillas que nunca se cierra.');
  }
  endRecord();
  return { records, error: null };
}

// --- analysis ----------------------------------------------------------------------------------------------------

/** The same sentence the server answers (`VersionNodeCsvImportService.SEMICOLON_SEPARATOR_MESSAGE`). */
export const SEMICOLON_SEPARATOR_MESSAGE =
  "El archivo parece usar ';' como separador. Guardalo con comas (,) y volvé a intentar.";

/** Whether the header (the first line that is not blank) has `;` and no `,`, like `CsvUtil.looksSemicolonSeparated`. */
export function looksSemicolonSeparated(raw: string): boolean {
  const header = raw.split(/\r\n|\r|\n/).find((line) => line.replace(/\uFEFF/g, '').trim() !== '') ?? '';
  return header.includes(';') && !header.includes(',');
}

export interface CsvProblem {
  /** Record number (header = 1) or null when it is about the file. */
  line: number | null;
  message: string;
}

export interface CsvAnalysis {
  /** The first MAX_PROBLEMS problems, in file order. */
  problems: CsvProblem[];
  /** How many more problems there were beyond those shown. */
  hiddenProblemCount: number;
  nodeCount: number;
  connectionCount: number;
  scenarioCount: number;
  hasEconomicProfiles: boolean;
  identityCount: number;
  /** Verticals of the NODE rows whose `nodeKind` is known, in catalog order. */
  verticals: Vertical[];
  /** Name and backend `type.nodeType` of every well-formed NODE row, in file order (null type when the kind is unknown). */
  nodes: CsvNodeRow[];
}

export interface CsvNodeRow {
  name: string;
  nodeType: string | null;
}

const EMPTY: CsvAnalysis = {
  problems: [],
  hiddenProblemCount: 0,
  nodeCount: 0,
  connectionCount: 0,
  scenarioCount: 0,
  hasEconomicProfiles: false,
  identityCount: 0,
  verticals: [],
  nodes: [],
};

const VERTICAL_ORDER = Object.keys(VERTICAL_LABELS) as Vertical[];
export const MAX_PROBLEMS = 50;

function blocked(message: string): CsvAnalysis {
  return { ...EMPTY, problems: [{ line: null, message }] };
}

function typeJsonExample(rule: NodeTypeRule): string {
  return JSON.stringify({ vertical: rule.vertical, role: rule.role, nodeType: rule.nodeType });
}

/**
 * Checks the `type` cell of a NODE row against what its `nodeKind` implies (the backend's `NodeTypeEnum`), one
 * sentence per problem, to be shown after "Línea N: ". Empty when the cell is right or the kind is unknown.
 */
export function checkNodeTypeCell(kind: string, cell: string): string[] {
  const rule = NODE_TYPE_RULES[kind];
  if (!rule) {
    return [];
  }
  const example = typeJsonExample(rule);
  if (cell === '') {
    return [`falta el valor de type. Para ${kind} es ${example}`];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cell);
  } catch {
    return [`la columna type no contiene un JSON válido. Para ${kind} tiene que ser ${example}`];
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return [`la columna type debe ser un objeto JSON. Para ${kind} es ${example}`];
  }
  const fields = parsed as Record<string, unknown>;
  const checks: [keyof NodeTypeRule, string][] = [
    ['vertical', 'la vertical'],
    ['role', 'el rol'],
    ['nodeType', 'type.nodeType'],
  ];
  const problems: string[] = [];
  for (const [key, label] of checks) {
    const actual = fields[key];
    if (actual === rule[key]) {
      continue;
    }
    const said =
      actual === undefined ? 'el archivo no lo indica' : `el archivo dice ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`;
    const spelling =
      key === 'nodeType' && rule.nodeType !== kind ? `. Se escribe así aunque nodeKind use la ortografía ${kind}` : '';
    problems.push(`${kind} debe tener ${label} ${rule[key]} (${said})${spelling}`);
  }
  return problems;
}

/** "Y N problemas más." for the problems beyond the ones listed. */
export function hiddenProblemsMessage(count: number): string {
  return count === 1 ? 'Y 1 problema más.' : `Y ${count} problemas más.`;
}

/** A first look at the file: what it carries and the problems the backend would certainly reject. Not a validator. */
export function analyzeNodesCsv(raw: string): CsvAnalysis {
  if (raw.trim() === '') {
    return blocked('El archivo está vacío.');
  }
  if (raw.includes('\uFFFD')) {
    return blocked('El archivo tiene que estar guardado como CSV UTF-8: hay caracteres que no se pueden leer.');
  }
  // Before parsing: with ';' every line is one field, so the later errors would not say what is wrong.
  if (looksSemicolonSeparated(raw)) {
    return blocked(SEMICOLON_SEPARATOR_MESSAGE);
  }
  const { records, error } = parseCsvRecords(raw);
  if (error) {
    return blocked(error);
  }
  if (records.length < 2) {
    return blocked('El archivo necesita un encabezado y al menos una fila de datos.');
  }
  if (records.length - 1 > MAX_DATA_ROWS) {
    return blocked(`El archivo tiene ${records.length - 1} filas de datos y el máximo es ${MAX_DATA_ROWS}.`);
  }
  const headers = records[0];
  if (headers.some((header) => header === '')) {
    return blocked('El encabezado tiene una columna sin nombre.');
  }
  if (new Set(headers).size !== headers.length) {
    return blocked('El encabezado repite el nombre de una columna.');
  }
  const column = (name: string) => headers.indexOf(name);
  const kindColumn = column('nodeKind');
  if (kindColumn < 0) {
    return blocked('Al encabezado le falta la columna nodeKind.');
  }
  const typeColumn = column('recordType');
  const nodeTypeColumn = column('type');
  const profileColumn = column('economicProfile');
  const identityColumn = column('identity');
  const nameColumn = column('name');

  const problems: CsvProblem[] = [];
  let hiddenProblemCount = 0;
  const report = (line: number | null, message: string) => {
    if (problems.length < MAX_PROBLEMS) {
      problems.push({ line, message });
    } else {
      hiddenProblemCount += 1;
    }
  };
  const verticals = new Set<Vertical>();
  const identities = new Set<string>();
  let nodeCount = 0;
  let connectionCount = 0;
  let scenarioCount = 0;
  let identityCount = 0;
  let hasEconomicProfiles = false;
  const nodes: CsvNodeRow[] = [];

  for (let index = 1; index < records.length; index += 1) {
    const row = records[index];
    const line = index + 1;
    if (row.length !== headers.length) {
      report(line, `tiene ${row.length} campos y el encabezado define ${headers.length}. Revisá las comas y las comillas.`);
      continue;
    }
    const recordType = typeColumn >= 0 ? row[typeColumn].toUpperCase() : 'NODE';
    if (typeColumn >= 0 && !RECORD_TYPES.includes(recordType)) {
      report(line, row[typeColumn] === '' ? 'falta el valor de recordType (NODE, CONNECTION o SCENARIO).' : `el tipo de fila «${row[typeColumn]}» no existe. Valores admitidos: ${RECORD_TYPES.join(', ')}.`);
      continue;
    }
    if (recordType === 'CONNECTION') {
      connectionCount += 1;
      continue;
    }
    if (recordType === 'SCENARIO') {
      scenarioCount += 1;
      if (scenarioCount > 1) {
        report(line, 'el archivo puede tener una sola fila SCENARIO.');
      }
      continue;
    }
    nodeCount += 1;
    const kind = row[kindColumn].toUpperCase();
    nodes.push({ name: nameColumn >= 0 ? row[nameColumn] : '', nodeType: NODE_TYPE_RULES[kind]?.nodeType ?? null });
    if (kind === '') {
      report(line, 'falta el valor de nodeKind (el tipo de nodo).');
    } else if (NODE_KIND_VERTICAL[kind]) {
      verticals.add(NODE_KIND_VERTICAL[kind]);
      if (nodeTypeColumn >= 0) {
        for (const message of checkNodeTypeCell(kind, row[nodeTypeColumn])) {
          report(line, message);
        }
      }
    } else {
      report(line, `el tipo de nodo «${row[kindColumn]}» no existe. Valores admitidos: ${Object.keys(NODE_KIND_VERTICAL).join(', ')}.`);
    }
    if (profileColumn >= 0 && row[profileColumn] !== '') {
      hasEconomicProfiles = true;
    }
    const identity = identityColumn >= 0 ? row[identityColumn] : '';
    if (identity !== '') {
      identityCount += 1;
      if (!UUID_PATTERN.test(identity)) {
        report(line, 'la columna identity debe contener un UUID válido o quedar vacía.');
      } else if (identities.has(identity.toLowerCase())) {
        report(line, `la identidad ${identity} aparece repetida en el archivo. Cada nodo debe tener una identidad única.`);
      } else {
        identities.add(identity.toLowerCase());
      }
    }
  }
  if (nodeCount === 0 && problems.length === 0) {
    report(null, 'El archivo necesita al menos una fila de nodo (NODE).');
  }
  if (hasEconomicProfiles && scenarioCount === 0) {
    report(null, 'Hay nodos con economicProfile, pero falta la fila SCENARIO con economicScenario.');
  }
  return {
    problems,
    hiddenProblemCount,
    nodeCount,
    connectionCount,
    scenarioCount,
    hasEconomicProfiles,
    identityCount,
    verticals: VERTICAL_ORDER.filter((vertical) => verticals.has(vertical)),
    nodes,
  };
}

export function formatProblem(problem: CsvProblem): string {
  return problem.line === null ? problem.message : `Línea ${problem.line}: ${problem.message}`;
}

// --- permissions -------------------------------------------------------------------------------------------------

export const NO_IMPORT_PERMISSION_MESSAGE = 'No tenés permiso para importar nodos en esta versión.';

/** Deny by default: only a loaded `/access` with edit rights on this very version lets the import start. */
export function canImportInto(access: ProjectAccess | null | undefined, versionId: string | null | undefined): boolean {
  return findVersionAccess(access, versionId)?.canEdit === true;
}

/** What this file needs that the caller does not have, one sentence each. Empty when nothing is missing. */
export function importPermissionBlockers(analysis: CsvAnalysis, version: VersionAccess | null): string[] {
  if (!version || !version.canEdit) {
    return [NO_IMPORT_PERMISSION_MESSAGE];
  }
  const blockers: string[] = [];
  const missing = analysis.verticals.filter((vertical) => !version.editableVerticals.includes(vertical));
  if (missing.length > 0) {
    blockers.push(
      `El archivo trae nodos de ${missing.map((vertical) => VERTICAL_LABELS[vertical]).join(', ')} y no podés editar ` +
        `${missing.length === 1 ? 'esa vertical' : 'esas verticales'} en esta versión. Quitá esas filas o pedí el rol de Editor.`,
    );
  }
  if (analysis.connectionCount > 0 && !version.canEditConnections) {
    blockers.push('El archivo trae conexiones y no tenés permiso para editar las conexiones de esta versión.');
  }
  if ((analysis.scenarioCount > 0 || analysis.hasEconomicProfiles) && !version.canEditEconomicConfiguration) {
    blockers.push('El archivo trae configuración económica y no tenés permiso para editarla en esta versión.');
  }
  return blockers;
}

// --- the scenario the economics are written to -------------------------------------------------------------------

/** The name of the version's default scenario, or null when the list does not tell. */
export function defaultScenarioName(scenarios: Pick<ScenarioSummary, 'name' | 'defaultScenario'>[]): string | null {
  return scenarios.find((scenario) => scenario.defaultScenario)?.name.trim() || null;
}

/** How the window names that scenario, to follow «el », «del » or «en el ». It never makes a name up. */
export function defaultScenarioLabel(name: string | null): string {
  return name ? `escenario «${name}» (el escenario por defecto de esta versión)` : 'escenario por defecto de esta versión';
}

// --- warnings that need a confirmation --------------------------------------------------------------------------

export interface ImportWarning {
  id: 'adds-only' | 'replaces-base-economics';
  text: string;
}

export function importWarnings(analysis: CsvAnalysis, versionName: string, scenarioName: string | null = null): ImportWarning[] {
  const warnings: ImportWarning[] = [
    {
      id: 'adds-only',
      text:
        `Solo agrega nodos a «${versionName}» (los que ya están quedan duplicados) y no hay deshacer: ` +
        'los nodos importados se borran uno por uno desde el editor.',
    },
  ];
  if (analysis.scenarioCount > 0) {
    warnings.push({
      id: 'replaces-base-economics',
      text:
        `La fila SCENARIO reemplaza toda la configuración económica del ${defaultScenarioLabel(scenarioName)}. ` +
        'Los demás escenarios no se modifican, pero quedan desactualizados si usan los nodos nuevos.',
    });
  }
  return warnings;
}

// --- nodes the version already has ------------------------------------------------------------------------------

export { normalizeNodeName, nodeMatchKey };

/** How many names the duplicate warning lists before it says "y N más". */
export const MAX_LISTED_MATCHES = 5;

export interface ExistingNodesCheck {
  /** False when the version's nodes could not be read: nothing is known about repeats. */
  known: boolean;
  /** Visible (not REMOVED) nodes the version has. */
  existingNodeCount: number;
  /** NODE rows of the file whose name and type a visible node of the version already has. */
  matchCount: number;
  /** The names of those rows as the file writes them, without repeats, in file order. */
  matchNames: string[];
  /** The file has a SCENARIO row and the version already has nodes. */
  replacesEconomics: boolean;
}

/**
 * Compares the file's NODE rows with the version's diagram, by name (normalized) and type. REMOVED nodes do not
 * count: the editor hides them and the importer does not look at names. `diagram` null means it could not be read.
 */
export function checkExistingNodes(analysis: CsvAnalysis, diagram: Diagram | null): ExistingNodesCheck {
  if (!diagram) {
    return { known: false, existingNodeCount: 0, matchCount: 0, matchNames: [], replacesEconomics: false };
  }
  const visible = diagram.nodes.filter((node) => node.state !== 'REMOVED');
  const existing = new Set(visible.map((node) => nodeMatchKey(node.name, node.type.nodeType)));
  let matchCount = 0;
  const names = new Map<string, string>();
  for (const row of analysis.nodes) {
    if (row.nodeType === null || normalizeNodeName(row.name) === '') {
      continue;
    }
    if (existing.has(nodeMatchKey(row.name, row.nodeType))) {
      matchCount += 1;
      const shown = row.name.trim().replace(/\s+/g, ' ');
      if (!names.has(normalizeNodeName(shown))) {
        names.set(normalizeNodeName(shown), shown);
      }
    }
  }
  return {
    known: true,
    existingNodeCount: visible.length,
    matchCount,
    matchNames: [...names.values()],
    replacesEconomics: analysis.scenarioCount > 0 && visible.length > 0,
  };
}

/** The import asks once more («Importar igual») when it would repeat nodes, replace economics or nothing is known. */
export function needsExistingNodesConfirmation(check: ExistingNodesCheck): boolean {
  return !check.known || check.matchCount > 0 || check.replacesEconomics;
}

export interface ExistingNodesWarning {
  title: string;
  paragraphs: string[];
}

/** «A», «B» y «C» — the names the warning lists, with "y N más" past MAX_LISTED_MATCHES. */
function listedNames(names: string[]): string {
  const shown = names.slice(0, MAX_LISTED_MATCHES).map((name) => `«${name}»`);
  const rest = names.length - shown.length;
  if (rest > 0) {
    return `${shown.join(', ')} y ${rest} más`;
  }
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}` : shown.join('');
}

/** «N nodos del archivo ya existen en «V» con el mismo nombre y tipo: <names>. El importador solo agrega…» */
function repeatedNodesParagraph(count: number, names: string, versionName: string): string {
  const rows = count === 1 ? '1 nodo del archivo ya existe' : `${count.toLocaleString('es-AR')} nodos del archivo ya existen`;
  return (
    `${rows} en «${versionName}» con el mismo nombre y tipo${names ? `: ${names}` : ''}. ` +
    'El importador solo agrega nodos: si seguís, quedan copias en la versión.'
  );
}

/**
 * What the confirmation step says, or null when nothing needs confirming. The economics paragraph follows
 * `VersionNodeCsvImportService.importNodes` → `EconomicService.saveImportedConfiguration` → `saveIn`: the stored
 * configuration of the version's default scenario is replaced whole, and its node profiles are only those of the
 * imported rows.
 */
export function existingNodesWarning(
  check: ExistingNodesCheck,
  versionName: string,
  scenarioName: string | null = null,
): ExistingNodesWarning | null {
  if (!needsExistingNodesConfirmation(check)) {
    return null;
  }
  if (!check.known) {
    return {
      title: 'No pudimos revisar los nodos de la versión',
      paragraphs: [
        `No se pudieron leer los nodos actuales de «${versionName}» para buscar repetidos. ` +
          'El importador solo agrega: si este archivo ya se importó antes, importarlo otra vez duplica sus nodos.',
      ],
    };
  }
  const paragraphs: string[] = [];
  if (check.matchCount > 0) {
    paragraphs.push(repeatedNodesParagraph(check.matchCount, listedNames(check.matchNames), versionName));
  }
  // With repeats, one paragraph: the economics replacement is already in «Antes de importar».
  if (check.replacesEconomics && check.matchCount === 0) {
    const existing =
      check.existingNodeCount === 1 ? 'el nodo que la versión ya tiene pierde' : `los ${check.existingNodeCount.toLocaleString('es-AR')} nodos que la versión ya tiene pierden`;
    paragraphs.push(
      `El archivo trae configuración económica (fila SCENARIO): reemplaza entera la configuración del ${defaultScenarioLabel(scenarioName)}, ` +
        `y ${existing} su perfil económico en ese escenario, si lo tenían. Los demás escenarios no cambian.`,
    );
  }
  return {
    title:
      check.matchCount > 0
        ? 'Estos nodos ya están en la versión'
        : `La economía del escenario ${scenarioName ? `«${scenarioName}»` : 'por defecto'} se reemplaza`,
    paragraphs,
  };
}

/**
 * After an import that ended without an answer (canceled, network, timeout, 5xx), the version is read again: what the
 * screen adds to the uncertain-result message. The server may still finish after a cancel, so "nothing yet" is no
 * all-clear.
 */
export function uncertainReloadMessage(check: ExistingNodesCheck, waitedMs = 0): string {
  if (!check.known) {
    return 'Tampoco pudimos volver a leer la versión. Revisala en el editor antes de reintentar.';
  }
  if (check.matchCount > 0) {
    const count = check.matchCount === 1 ? '1 nodo' : `${check.matchCount.toLocaleString('es-AR')} nodos`;
    return (
      `Volvimos a leer la versión y ya tiene ${count} con el mismo nombre y tipo que el archivo: ` +
      'es probable que la importación se haya completado. Revisala en el editor antes de reintentar.'
    );
  }
  const during = waitedMs >= 1000 ? ` durante ${Math.round(waitedMs / 1000)} segundos` : '';
  return (
    `Volvimos a leer la versión${during} y todavía no aparecen los nodos del archivo, pero el servidor puede terminar ` +
    'después. Revisá la versión en el editor antes de volver a importar.'
  );
}

/**
 * The «Importar igual» step built from the server's 409: the same wording as the screen's own check. The server lists at
 * most five names; when it may have more, the list ends in "entre otros".
 */
export function serverDuplicatesWarning(conflict: DuplicateNodesConflict, versionName: string): ExistingNodesWarning {
  const shown = conflict.names.slice(0, MAX_LISTED_MATCHES);
  const count = Math.max(conflict.count, 1);
  const maybeMore = shown.length === MAX_LISTED_MATCHES && count > shown.length;
  const names = maybeMore ? `${shown.map((name) => `«${name}»`).join(', ')}, entre otros` : listedNames(shown);
  return { title: 'Estos nodos ya están en la versión', paragraphs: [repeatedNodesParagraph(count, names, versionName)] };
}

/** Whether «Importar igual» should send `allowDuplicates=true`: only when the step was about repeated nodes. */
export function confirmAllowsDuplicates(check: ExistingNodesCheck): boolean {
  return !check.known || check.matchCount > 0;
}

// --- warnings of a finished import -------------------------------------------------------------------------------

/** One entry of the import response's optional `warnings`: saved anyway, but worth telling. */
export interface ServerImportWarning {
  /** Stable code: `FORBIDDEN_CONNECTION_PAIR` or `GRAPH_CYCLE`. */
  code: string;
  message: string;
  /** CSV record number (the header is 1). */
  record?: number;
}

export const GRAPH_CYCLE_CODE = 'GRAPH_CYCLE';
export const GRAPH_CYCLE_MESSAGE =
  'Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo';
export const MAX_LISTED_WARNINGS = 10;

/** The line the window shows: the server's sentence (it names the two nodes of a forbidden pair) and the row. */
export function serverWarningText(warning: ServerImportWarning): string {
  const text = warning.code === GRAPH_CYCLE_CODE ? GRAPH_CYCLE_MESSAGE : warning.message;
  return warning.record === undefined ? text : `${text} (línea ${warning.record})`;
}

/**
 * The warnings to list, at most `MAX_LISTED_WARNINGS`, and how many more there are. A cycle is always listed (first),
 * because it is the one that stops the version from being simulated and a long list of pairs must not hide it.
 */
export function listedServerWarnings(warnings: ServerImportWarning[]): { shown: ServerImportWarning[]; hidden: number } {
  const ordered = [
    ...warnings.filter((warning) => warning.code === GRAPH_CYCLE_CODE),
    ...warnings.filter((warning) => warning.code !== GRAPH_CYCLE_CODE),
  ];
  return { shown: ordered.slice(0, MAX_LISTED_WARNINGS), hidden: Math.max(0, ordered.length - MAX_LISTED_WARNINGS) };
}

/** What `send` answers: the imported count, alone or with the server's warnings. */
export type SentImport = number | { importedCount: number; warnings?: ServerImportWarning[] };

/** What the window does after an attempt: the next stage and what it shows. */
export type ImportStep =
  | { stage: 'result'; importedCount: number; warnings?: ServerImportWarning[]; finishedLate?: true }
  | { stage: 'confirm'; warning: ExistingNodesWarning; allowDuplicates: true }
  | { stage: 'review'; failure: ImportFailure; reloadNote: null }
  | { stage: 'uncertain'; failure: ImportFailure; reloadNote: string };

/**
 * Turns an attempt into the next step. A 409 for repeated nodes (another import landed meanwhile, or a retry after a
 * canceled import that did finish) opens the «Importar igual» step with the server's data; confirming it resends
 * with `allowDuplicates=true`.
 */
export function importStepAfter(attempt: ImportAttempt, versionName: string): ImportStep {
  if (attempt.ok) {
    return {
      stage: 'result',
      importedCount: attempt.importedCount,
      ...(attempt.warnings ? { warnings: attempt.warnings } : {}),
      ...(attempt.finishedLate ? { finishedLate: true as const } : {}),
    };
  }
  if (attempt.failure.kind === 'duplicates' && attempt.failure.duplicates) {
    return { stage: 'confirm', warning: serverDuplicatesWarning(attempt.failure.duplicates, versionName), allowDuplicates: true };
  }
  if (attempt.reload) {
    return { stage: 'uncertain', failure: attempt.failure, reloadNote: uncertainReloadMessage(attempt.reload, attempt.waitedMs ?? 0) };
  }
  return { stage: 'review', failure: attempt.failure, reloadNote: null };
}

export type ImportAttempt =
  | { ok: true; importedCount: number; warnings?: ServerImportWarning[]; finishedLate?: true }
  | { ok: false; failure: ImportFailure; reload: ExistingNodesCheck | null; waitedMs?: number };

/** After an uncertain result the version is read every 3 s for up to 60 s before the window calls it uncertain. */
export const UNCERTAIN_POLL_INTERVAL_MS = 3_000;
export const UNCERTAIN_POLL_TIMEOUT_MS = 60_000;

/** NODE rows a read of the version can find again: they have a known type and a name. */
function matchableRowCount(analysis: CsvAnalysis): number {
  return analysis.nodes.filter((row) => row.nodeType !== null && normalizeNodeName(row.name) !== '').length;
}

/**
 * Whether a read of the version shows the file's import landed: compared with the read made right before sending
 * (`baseline`), the version has at least as many more visible nodes as the file has NODE rows, and every row of the
 * file now has a node with its name and type. The import is one transaction, so it is all or nothing. Without a
 * baseline nothing can be told apart from nodes that were already there, so the answer is no.
 */
export function importLanded(analysis: CsvAnalysis, baseline: ExistingNodesCheck | null, check: ExistingNodesCheck): boolean {
  if (!baseline?.known || !check.known || analysis.nodeCount === 0) {
    return false;
  }
  return (
    check.existingNodeCount - baseline.existingNodeCount >= analysis.nodeCount &&
    check.matchCount >= matchableRowCount(analysis)
  );
}

const sleepFor = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** What reading the version again showed: whether the import landed, the last read and how long it waited. */
export interface ImportWait {
  landed: boolean;
  check: ExistingNodesCheck;
  waitedMs: number;
}

/**
 * Reads the version right away and then every `intervalMs` until the import shows up (see {@link importLanded}),
 * `timeoutMs` have gone by, or `signal` aborts (the window was closed). Without a baseline it reads once: no read
 * could tell the import apart. A failed read counts as unknown and the wait goes on.
 */
export async function waitForImport(input: {
  analysis: CsvAnalysis;
  baseline: ExistingNodesCheck | null;
  loadDiagram: () => Promise<Diagram | null>;
  intervalMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
}): Promise<ImportWait> {
  const intervalMs = input.intervalMs ?? UNCERTAIN_POLL_INTERVAL_MS;
  const timeoutMs = input.baseline?.known ? (input.timeoutMs ?? UNCERTAIN_POLL_TIMEOUT_MS) : 0;
  const sleep = input.sleep ?? sleepFor;
  let waitedMs = 0;
  for (;;) {
    let diagram: Diagram | null = null;
    try {
      diagram = await input.loadDiagram();
    } catch {
      diagram = null;
    }
    const check = checkExistingNodes(input.analysis, diagram);
    if (importLanded(input.analysis, input.baseline, check)) {
      return { landed: true, check, waitedMs };
    }
    if (waitedMs + intervalMs > timeoutMs || input.signal?.aborted) {
      return { landed: false, check, waitedMs };
    }
    await sleep(intervalMs);
    waitedMs += intervalMs;
    if (input.signal?.aborted) {
      return { landed: false, check, waitedMs };
    }
  }
}

/**
 * Sends the file. When the result is uncertain (no answer from the server, or a 5xx such as a proxy's 504), it calls
 * `onUncertain` and reads the version again for a while ({@link waitForImport}): if the file's nodes show up the import
 * finished after all and counts as done (`finishedLate`, without the server's warnings, which never arrived). A
 * rejected file (the server answered) is not re-read.
 */
export async function attemptImport(input: {
  analysis: CsvAnalysis;
  send: () => Promise<SentImport>;
  loadDiagram: () => Promise<Diagram | null>;
  classify: (error: unknown) => ImportFailure;
  /** The read of the version made right before sending; null when it could not be read. */
  baseline?: ExistingNodesCheck | null;
  onUncertain?: () => void;
  wait?: { intervalMs?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void>; signal?: AbortSignal };
}): Promise<ImportAttempt> {
  try {
    const sent = await input.send();
    const { importedCount, warnings } = typeof sent === 'number' ? { importedCount: sent, warnings: undefined } : sent;
    return { ok: true, importedCount, ...(warnings?.length ? { warnings } : {}) };
  } catch (error) {
    const failure = input.classify(error);
    if (failure.kind !== 'uncertain') {
      return { ok: false, failure, reload: null };
    }
    input.onUncertain?.();
    const waited = await waitForImport({
      analysis: input.analysis,
      baseline: input.baseline ?? null,
      loadDiagram: input.loadDiagram,
      ...input.wait,
    });
    if (waited.landed) {
      return { ok: true, importedCount: input.analysis.nodeCount, finishedLate: true };
    }
    return { ok: false, failure, reload: waited.check, waitedMs: waited.waitedMs };
  }
}

/** Shown on a result found by reading the version again: the server's own answer, and its warnings, never arrived. */
export const FINISHED_LATE_MESSAGE =
  'La importación terminó después de la espera. No recibimos las advertencias del servidor: revisá las conexiones en el editor.';

/** The import may start only with a clean file, nothing blocking it and every warning acknowledged. */
export function canStartImport(input: {
  analysis: CsvAnalysis | null;
  blockers: string[];
  confirmed: boolean;
  sending: boolean;
}): boolean {
  return (
    input.analysis !== null &&
    input.analysis.problems.length === 0 &&
    input.analysis.nodeCount > 0 &&
    input.blockers.length === 0 &&
    input.confirmed &&
    !input.sending
  );
}

/** The confirm button: it says what the file carries once the file is readable and clean. */
export function importButtonLabel(analysis: CsvAnalysis | null): string {
  if (!analysis || analysis.problems.length > 0 || analysis.nodeCount === 0) {
    return 'Importar';
  }
  const nodes = `${analysis.nodeCount.toLocaleString('es-AR')} ${analysis.nodeCount === 1 ? 'nodo' : 'nodos'}`;
  if (analysis.connectionCount === 0) {
    return `Importar ${nodes}`;
  }
  const connections = analysis.connectionCount === 1 ? 'conexión' : 'conexiones';
  return `Importar ${nodes} y ${analysis.connectionCount.toLocaleString('es-AR')} ${connections}`;
}

// --- results -----------------------------------------------------------------------------------------------------

export function importedNodesMessage(count: number): string {
  return count === 1 ? 'Se importó 1 nodo.' : `Se importaron ${count} nodos.`;
}

export function importSummary(analysis: CsvAnalysis): string {
  const parts = [`${analysis.nodeCount} ${analysis.nodeCount === 1 ? 'nodo' : 'nodos'}`];
  if (analysis.connectionCount > 0) {
    parts.push(`${analysis.connectionCount} ${analysis.connectionCount === 1 ? 'conexión' : 'conexiones'}`);
  }
  if (analysis.scenarioCount > 0) {
    parts.push('configuración económica');
  }
  return parts.join(', ');
}

/** Where "Ver en el editor" and "Ver escenarios" lead once the import is done. */
export function importDestinations(projectId: string, versionId: string): { editor: string; scenarios: string } {
  return { editor: versionOperationPath(versionId), scenarios: versionScenariosPath(projectId, versionId) };
}

export interface ImportFailure {
  /**
   * `rejected`: the server answered and nothing was imported. `uncertain`: no answer, it may have finished.
   * `duplicates`: the server refused rows that repeat nodes of the version (409 `DUPLICATE_NODES_IN_VERSION`); nothing
   * was imported and the screen asks «Importar igual» instead of showing an error.
   */
  kind: 'rejected' | 'uncertain' | 'duplicates';
  text: string;
  line: number | null;
  /** The backend's original text when it could not be translated. */
  detail: string | null;
  /** Only for `duplicates`: what the server says repeats. */
  duplicates?: DuplicateNodesConflict;
}

/**
 * Turns how the request failed into what the screen shows. `message` is the backend's `ApiResponse.message`;
 * `fallback` is the already-translated text for statuses without a specific rule (403, 404, ...).
 */
export function classifyImportFailure(input: {
  status: number | null;
  canceled: boolean;
  message: string | null;
  fallback: string;
  /** `getDuplicateNodesConflict(error)`: set only for the importer's 409 with its code. */
  duplicates?: DuplicateNodesConflict | null;
}): ImportFailure {
  if (input.duplicates) {
    return { kind: 'duplicates', text: '', line: null, detail: null, duplicates: input.duplicates };
  }
  if (input.canceled) {
    return { kind: 'uncertain', text: `Cancelaste la importación. ${UNCERTAIN_RESULT_MESSAGE}`, line: null, detail: null };
  }
  if (input.status === null) {
    return {
      kind: 'uncertain',
      text: `Se perdió la conexión con el servidor durante la importación. ${UNCERTAIN_RESULT_MESSAGE}`,
      line: null,
      detail: null,
    };
  }
  if (input.status >= 500) {
    return {
      kind: 'uncertain',
      text: `El servidor no pudo completar la importación. ${UNCERTAIN_RESULT_MESSAGE}`,
      line: null,
      detail: null,
    };
  }
  if (input.status === 413) {
    return { kind: 'rejected', text: 'El archivo supera el máximo de 10 MB.', line: null, detail: null };
  }
  if (input.status === 400 && input.message) {
    const described = describeCsvImportError(input.message);
    return { kind: 'rejected', text: described.text, line: described.line, detail: described.detail };
  }
  return { kind: 'rejected', text: input.fallback, line: null, detail: null };
}

/** What to tell the caller when the request ended without a response: the server may have finished anyway. */
export const UNCERTAIN_RESULT_MESSAGE =
  'No sabemos si el servidor llegó a importar el archivo. Revisá los nodos de la versión en el editor antes de volver a subirlo: ' +
  'si ya están, subirlo otra vez los duplica.';

// --- templates ---------------------------------------------------------------------------------------------------

export type TemplateKind = 'operational' | 'connections' | 'full';

const COMMON = [
  'nodeKind', 'name', 'state', 'lifespanInMonths', 'upkeepCosts', 'maintenanceIntervalInDays', 'operatingCosts',
  'wastePercentage', 'type', 'investmentCost',
];
const WELL = ['maxCollectionCapacity', 'declineCurve', 'gasRichness', 'dtmTime', 'dtmCost', 'surface', 'maintenanceDeclinePercent'];
const TREATMENT = ['maxTreatmentCapacity', 'contaminantWaste', 'intermediateStorage', 'treatmentCost', 'treatedGasStorage'];
const PIPELINE = ['maxFlowCapacity', 'length', 'lossPerKm'];

function quote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function line(values: string[]): string {
  return values.map(quote).join(',');
}

const WELL_TYPE = '{"vertical":"EXTRACTION","role":"GENERATOR","nodeType":"WELL"}';
const TREATMENT_TYPE = '{"vertical":"EXTRACTION","role":"INTERMEDIATE","nodeType":"TREATMENT_PLANT"}';
const PIPELINE_TYPE = '{"vertical":"TRANSPORTATION","role":"INTERMEDIATE","nodeType":"PIPELINE"}';
const NO_COSTS = '{"components":[]}';

function nodeValues(kind: string, name: string, type: string, specific: Record<string, string>, columns: string[]): string[] {
  const base: Record<string, string> = {
    nodeKind: kind, name, state: 'RUNNING', lifespanInMonths: '240', upkeepCosts: '1000', maintenanceIntervalInDays: '30',
    operatingCosts: '5000', wastePercentage: '0.02', type, investmentCost: NO_COSTS, ...specific,
  };
  return columns.map((column) => base[column] ?? '');
}

const WELL_SPECIFIC = {
  maxCollectionCapacity: '1000000', declineCurve: '{"type":"CONSTANT","val_a":0.25}', gasRichness: '0.85', dtmTime: '0',
  dtmCost: '500', surface: '1200', maintenanceDeclinePercent: '0.2',
};
const TREATMENT_SPECIFIC = {
  maxTreatmentCapacity: '800000', contaminantWaste: '0.01', intermediateStorage: '100', treatmentCost: '1', treatedGasStorage: '0',
};
const PIPELINE_SPECIFIC = { maxFlowCapacity: '800000', length: '120', lossPerKm: '0.001' };

/**
 * The example income: the SCENARIO row has no node rules of its own, so the income is a commercial contract delivered
 * by the pipeline (`deliveryNodeId` is the file's own node id), priced per «Mt» of its output, with the conversion that
 * rule needs and its tax treatment. With it the imported «Escenario base» is ready to simulate (it only warns that it
 * has no costs and no investment assets).
 */
const EXAMPLE_INCOME_YEARS = [2031, 2032, 2033, 2034, 2035];
const SCENARIO_JSON =
  '{"startYear":2030,"years":5,"currency":"USD","wacc":0.1,' +
  '"taxEntities":[{"id":"empresa-1","name":"Empresa 1","jurisdiction":"HYPOTHETICAL","taxRate":0.3,"carryLosses":true,' +
  '"openingLoss":0,"lossExpiryYears":null,"lossOffsetLimit":1,"taxPaymentLagYears":0}],' +
  '"boundary":["empresa-1"],"adjustments":[],' +
  '"contracts":[{"id":"contrato-1","deliveryNodeId":"gasoducto-1","revenueRule":{"id":"ingreso-1","concept":"Venta de gas",' +
  '"taxEntityId":"empresa-1","counterpartyId":null,"direction":"INCOME","cashClassification":"CASH","driver":"OUTPUT_VOLUME",' +
  '"unitValue":100000,"unit":"Mt","currency":"USD","validFrom":"2031-01-01","validTo":"2035-12-31","occurrences":[' +
  EXAMPLE_INCOME_YEARS.map((year) => `{"recognitionDate":"${year}-12-31","cashDate":"${year}-12-31"}`).join(',') +
  ']}}],"assets":[],' +
  '"taxTreatments":[{"concept":"Venta de gas","taxEntityId":"empresa-1","validFrom":"2030-01-01","validTo":"2035-12-31",' +
  '"classification":"TAXABLE","deductibleFraction":0}],' +
  '"conversions":[{"nodeId":"gasoducto-1","metric":"OUTPUT_VOLUME","rawUnit":"SIMULATOR_UNIT","unit":"Mt",' +
  '"factor":0.000001,"annualQuantity":null}]}';
const PROFILE_JSON = '{"ownership":[{"taxEntityId":"empresa-1","share":1}],"rules":[]}';

/**
 * Example files, each one a complete file on its own: `operational` (nodes only), `connections` (nodes and their
 * connection) and `full` (the same plus the economics). Every CONNECTION follows the editor's value-chain rules
 * (`canConnect`; a test checks it). None has an `identity` column on purpose: it is optional, and an identity copied
 * from another file would be rejected when it already exists in the version.
 */
export function buildTemplateCsv(kind: TemplateKind): string {
  if (kind === 'operational') {
    const columns = [...COMMON, ...WELL];
    return [line(columns), line(nodeValues('WELL', 'Pozo Norte', WELL_TYPE, WELL_SPECIFIC, columns))].join('\r\n') + '\r\n';
  }
  const economic = kind === 'full';
  const columns = [
    'recordType', 'id', 'fromNodeId', 'toNodeId', ...COMMON, ...TREATMENT, ...PIPELINE,
    ...(economic ? ['economicProfile', 'economicScenario'] : []),
  ];
  const row = (values: Record<string, string>) => line(columns.map((column) => values[column] ?? ''));
  const node = (id: string, kind: string, name: string, type: string, specific: Record<string, string>) => {
    const cells = nodeValues(kind, name, type, specific, columns);
    return row({
      ...Object.fromEntries(columns.map((column, index) => [column, cells[index]])),
      recordType: 'NODE',
      id,
      ...(economic ? { economicProfile: PROFILE_JSON } : {}),
    });
  };
  return (
    [
      line(columns),
      node('planta-1', 'TREATMENT_PLANT', 'Planta de tratamiento 1', TREATMENT_TYPE, TREATMENT_SPECIFIC),
      node('gasoducto-1', 'PIPELINE', 'Gasoducto 1', PIPELINE_TYPE, PIPELINE_SPECIFIC),
      row({ recordType: 'CONNECTION', fromNodeId: 'planta-1', toNodeId: 'gasoducto-1' }),
      ...(economic ? [row({ recordType: 'SCENARIO', economicScenario: SCENARIO_JSON })] : []),
    ].join('\r\n') + '\r\n'
  );
}

const TEMPLATE_FILE_NAMES: Record<TemplateKind, string> = {
  operational: 'plantilla-nodos.csv',
  connections: 'plantilla-nodos-y-conexiones.csv',
  full: 'plantilla-nodos-con-economia.csv',
};

export function templateFileName(kind: TemplateKind): string {
  return TEMPLATE_FILE_NAMES[kind];
}

/** Collapsed help in the import window about the optional `identity` column. */
export const IDENTITY_HELP =
  'La columna identity es opcional. Si la incluís, cada valor tiene que ser un UUID que no exista ya en esta versión ' +
  'y que no se repita en el archivo; si la dejás vacía, el sistema genera una identidad nueva.';

/** Collapsed help in the import window about `type`: the vertical and the role follow from the node type. */
export const NODE_TYPE_HELP =
  'En la columna type, el rol y la vertical se deducen del tipo de nodo: tienen que coincidir con nodeKind ' +
  '(por ejemplo, un SEAPORT_TERMINAL es siempre SINK de la vertical EXPORT). Las plantillas traen el valor correcto.';
