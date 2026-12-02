import type { Driver, EconomicConfiguration, EconomicRule, Scenario } from '../types/economics';
import type { ReadinessIssue } from '../types/scenarioConfiguration';

export interface RuleDraft {
  id: string; concept: string; direction: 'INCOME' | 'EXPENSE'; driver: Driver;
  tariffs?: { normal: string; surplus: string }[];
  nodeId: string; value: string; unit: string; factor: string; from: string; to: string;
}
export interface AssetDraft {
  id: string; concept: string; nodeId: string; cost: string; residual: string;
  purchase: string; service: string; life: string;
}
export interface EconomicDraft {
  startYear: string; years: string; currency: string; wacc: string;
  entityId: string; entityName: string; taxRate: string;
  rules: RuleDraft[]; assets: AssetDraft[];
  surplusRoutes?: EconomicConfiguration["surplusRoutes"];
}
export const sections = ['General', 'Inversion', 'Ingresos', 'Costos', 'Impuestos'] as const;
export type Section = typeof sections[number];
/** What the screen calls each section; the identifiers stay without accents. */
export const sectionLabels: Record<Section, string> = {
  General: 'General', Inversion: 'Inversión', Ingresos: 'Ingresos', Costos: 'Costos', Impuestos: 'Impuestos',
};
// LNG_CAMER is the existing backend enum name for LNG carriers.
export function nodesForDriver(nodes: Scenario['nodes'], driver: Driver) {
  if (driver === 'DISTRIBUTED_VOLUME') return nodes.filter(n => ['INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION'].includes(n.type));
  return driver === 'EXPORTED_VOLUME' ? nodes.filter(n => n.type === 'LNG_CAMER') : nodes;
}
/** The node an investment points to when it is no longer one of the version's nodes (removed later, old configuration); '' otherwise. */
export function unlistedAssetNodeId(nodes: Scenario['nodes'], nodeId: string) {
  return nodeId && !nodes.some(n => n.id === nodeId) ? nodeId : '';
}
/** The investment-by-node filter, or «Todos los nodos» ('*') when the filtered node is no longer one of the version's nodes. '' (no node) always stays. */
export function assetNodeFilterValue(nodes: Scenario['nodes'], filter: string) {
  return filter === '*' || filter === '' || nodes.some(n => n.id === filter) ? filter : '*';
}
export const MISSING_NODE_OPTION = 'Nodo que ya no existe';
export function changeRuleDriver(rule: RuleDraft, driver: Driver, nodes: Scenario['nodes']): RuleDraft {
  const compatible = driver !== 'FIXED' && nodesForDriver(nodes, driver).some(n => n.id === rule.nodeId);
  // A volume rule starts with the default unit (Mt); a fixed amount has none (it is in the scenario's currency).
  return { ...rule, driver, nodeId: compatible ? rule.nodeId : '',
    unit: compatible ? rule.unit : driver === 'FIXED' ? '' : DEFAULT_COMMERCIAL_UNIT, factor: compatible ? rule.factor : '' };
}
export function emptyDraft(): EconomicDraft {
  return { startYear: String(new Date().getFullYear()), years: '10', currency: 'USD', wacc: '',
    entityId: crypto.randomUUID(), entityName: '', taxRate: '', rules: [], assets: [] };
}
const number = (value: string) => Number(value.replace(',', '.'));
const validNumber = (s: string, min = 0, max = Infinity) =>
  /^\d+(?:[.,]\d{1,12})?$/.test(s) && Number.isFinite(number(s)) && number(s) >= min && number(s) <= max;
const integer = (s: string, min: number, max: number) => /^\d+$/.test(s) && number(s) >= min && number(s) <= max;
const label = (s: string) => s.trim().length > 0 && s.length <= 120;
const endDate = (year: number) => `${year}-12-31`;
const startDate = (year: number) => `${year}-01-01`;
const realDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

/** A node as the readiness rules see it; the operational values come from the scenario configuration's `nodes`. */
export type ReadinessNode = Scenario['nodes'][number] & { lifespanInMonths?: number | null; startupDate?: string | null };

const issue = (section: Section, path: string, message: string, severity: ReadinessIssue['severity'] = 'ERROR'): ReadinessIssue =>
  ({ section, path, message, severity });
/** A blocking item corrected on a node of the version (`ReadinessIssue.nodeError` in the backend). */
const nodeIssue = (section: Section, path: string, message: string): ReadinessIssue =>
  ({ section, path, message, severity: 'ERROR', fixIn: 'NODE' });

/**
 * Every field the simple editor still needs, one issue per missing value, with its section and path. Same checks,
 * messages and paths as `ScenarioReadinessRules.draftFields` in the backend.
 */
export function draftFieldIssues(d: EconomicDraft, nodes: Scenario['nodes']): ReadinessIssue[] {
  const out: ReadinessIssue[] = [];
  const push = (section: Section, path: string, message: string) => out.push(issue(section, path, message));
  const start = number(d.startYear), end = start + number(d.years);
  if (!integer(d.startYear, 1900, 9000)) push('General', 'startYear', 'Ingresá un año de inversión entre 1900 y 9000.');
  if (!integer(d.years, 1, 100)) push('General', 'years', 'El horizonte debe tener entre 1 y 100 años.');
  if (!/^[A-Z]{3}$/.test(d.currency) || !Intl.supportedValuesOf('currency').includes(d.currency)) push('General', 'currency', 'Elegí una moneda ISO válida.');
  if (!validNumber(d.wacc)) push('General', 'wacc', 'Ingresá un WACC no negativo.');
  if (!label(d.entityName)) push('Impuestos', 'entityName', 'Ingresá el nombre de la entidad (hasta 120 caracteres).');
  if (!validNumber(d.taxRate, 0, 100)) push('Impuestos', 'taxRate', 'Ingresá una tasa entre 0 y 100 %.');
  const nodeExists = (id: string) => nodes.some(n => n.id === id);
  const concepts = new Set<string>();
  const register = (concept: string, section: Section, path: string) => {
    if (!label(concept)) push(section, path, 'Cada concepto debe tener entre 1 y 120 caracteres.');
    if (concepts.has(concept)) push(section, path, 'Los conceptos deben ser únicos, incluida la depreciación.');
    concepts.add(concept);
  };
  for (const a of d.assets) {
    const p = 'assets.' + a.id + '.';
    register(a.concept, 'Inversion', p + 'concept'); register(a.concept + '.depreciation', 'Inversion', p + 'concept');
    if (!validNumber(a.cost) || !validNumber(a.residual) || number(a.residual) > number(a.cost)) push('Inversion', p + 'cost', 'Revisá el importe y el residual de ' + a.concept + '.');
    if (!integer(a.life, 1, 1200)) push('Inversion', p + 'life', (a.concept || 'Activo sin concepto') + ': la vida útil debe tener entre 1 y 1200 meses.');
    if (!realDate(a.purchase) || +a.purchase.slice(0, 4) < start || +a.purchase.slice(0, 4) > end) push('Inversion', p + 'purchase', (a.concept || 'Activo sin concepto') + ': compra y pago deben tener una fecha válida entre ' + start + ' y ' + end + '.');
    if (!realDate(a.service) || a.service < a.purchase) push('Inversion', p + 'service', (a.concept || 'Activo sin concepto') + ': la puesta en servicio debe ser válida e igual o posterior a la compra.');
    if (a.nodeId && !nodeExists(a.nodeId)) push('Inversion', p + 'nodeId', 'Un activo referencia un nodo que ya no existe.');
  }
  const conversions = new Map<string, string>();
  for (const r of d.rules) {
    const section = r.direction === 'INCOME' ? 'Ingresos' : 'Costos';
    const p = 'rules.' + r.id + '.';
    register(r.concept, section, p + 'concept');
    if (r.driver === 'DISTRIBUTED_VOLUME') {
      const node = nodesForDriver(nodes, r.driver).find(n => n.id === r.nodeId);
      if (!node || r.tariffs?.length !== (node.type === 'INTERNAL_CONSUMPTION' ? 4 : 1) ||
          r.tariffs.some(t => !validNumber(t.normal) || (t.surplus !== '' && !validNumber(t.surplus))))
        push(section, p + 'tariffs', 'Revisá las tarifas del consumo.');
    }
    if (!validNumber(r.value)) push(section, p + 'value', 'Ingresá un importe o tarifa válido para ' + r.concept + '.');
    if (!integer(r.from, start + 1, end) || !integer(r.to, number(r.from), end)) push(section, p + 'from', 'Los años de aplicación deben estar dentro del horizonte operativo.');
    if (r.driver !== 'FIXED') {
      if (!nodeExists(r.nodeId)) push(section, p + 'nodeId', 'Seleccioná un nodo válido.');
      if (r.driver === 'EXPORTED_VOLUME' && !nodesForDriver(nodes, r.driver).some(n => n.id === r.nodeId)) push(section, p + 'nodeId', 'El volumen exportado requiere un buque del escenario.');
      if (!label(r.unit) || !validNumber(r.factor) || number(r.factor) <= 0) push(section, p + 'unit', 'Completá la unidad y un factor de conversión mayor que cero.');
      const key = r.nodeId + ':' + r.driver, value = r.unit + ':' + number(r.factor);
      if (conversions.has(key) && conversions.get(key) !== value) push(section, p + 'unit', 'Las reglas del mismo nodo y volumen deben compartir unidad y conversión.');
      conversions.set(key, value);
    }
  }
  return out;
}

export const NO_INCOME = 'Agregá al menos un ingreso: sin ingresos el escenario no puede simularse.';
export const NO_EXPENSES = 'No cargaste costos: el resultado no descuenta costos operativos.';
export const NO_ASSETS = 'No cargaste activos de inversión: el resultado no incluye inversión inicial.';

const twoDigits = (n: number) => String(n).padStart(2, '0');

/**
 * The readiness rules on the draft (same as `ScenarioReadinessRules.draftRules`): at least one income, and every node a
 * volume rule uses must operate within the horizon (they block); no costs and no assets only warn.
 */
export function draftReadinessIssues(d: EconomicDraft, nodes: ReadinessNode[]): ReadinessIssue[] {
  const out: ReadinessIssue[] = [];
  if (!d.rules.some(r => r.direction === 'INCOME')) out.push(issue('Ingresos', 'rules', NO_INCOME));
  const start = /^\d{1,6}$/.test(d.startYear) ? Number(d.startYear) : null;
  const years = /^\d{1,6}$/.test(d.years) ? Number(d.years) : null;
  const horizonEnd = start === null || years === null ? null : Date.UTC(start + years + 1, 0, 1);
  const seen = new Set<string>();
  for (const r of d.rules) {
    if (r.driver === 'FIXED' || !r.nodeId || seen.has(r.id)) continue;
    seen.add(r.id);
    const node = nodes.find(n => n.id === r.nodeId);
    if (!node) continue;
    const section: Section = r.direction === 'INCOME' ? 'Ingresos' : 'Costos';
    const path = 'rules.' + r.id + '.nodeId';
    const concept = r.concept.trim() ? r.concept : 'Regla sin concepto';
    const startup = node.startupDate ? Date.parse(node.startupDate) : NaN;
    if (typeof node.lifespanInMonths === 'number' && node.lifespanInMonths <= 0) {
      out.push(nodeIssue(section, path, concept + ': el nodo «' + node.name + '» tiene vida útil 0, así que no opera en el horizonte. Corregí la vida útil en el nodo de la versión.'));
    } else if (horizonEnd !== null && !Number.isNaN(startup) && startup >= horizonEnd) {
      const when = new Date(startup);
      out.push(nodeIssue(section, path, concept + ': el nodo «' + node.name + '» se pone en marcha el ' + twoDigits(when.getUTCDate()) + '/' +
        twoDigits(when.getUTCMonth() + 1) + '/' + when.getUTCFullYear() + ', después del fin del horizonte (' + (start! + years!) +
        '). Corregí la fecha en el nodo o ampliá el horizonte.'));
    }
  }
  if (!d.rules.some(r => r.direction === 'EXPENSE')) out.push(issue('Costos', 'rules', NO_EXPENSES, 'WARNING'));
  if (!d.assets.length) out.push(issue('Inversion', 'assets', NO_ASSETS, 'WARNING'));
  return out;
}

/** Everything the draft still needs (fields, then rules). */
export function draftIssues(d: EconomicDraft, nodes: ReadinessNode[]): ReadinessIssue[] {
  return [...draftFieldIssues(d, nodes), ...draftReadinessIssues(d, nodes)];
}

/** Whether nothing blocks: WARNINGs never do. */
export function issuesReady(issues: ReadinessIssue[]): boolean {
  return !issues.some(i => i.severity === 'ERROR');
}

/** Whether the item is corrected on a node of the version, not in the scenario's configuration. */
export function fixedOnNode(i: ReadinessIssue): boolean {
  return i.fixIn === 'NODE';
}

/** Whether nothing the configuration itself must fix blocks: what the backend needs to publish a save (node items do not count). */
export function configurationReady(issues: ReadinessIssue[]): boolean {
  return !issues.some(i => i.severity === 'ERROR' && !fixedOnNode(i));
}

/** The blocking items that are corrected on a node, without repeats. */
export function nodeIssues(issues: readonly ReadinessIssue[]): ReadinessIssue[] {
  return [...new Map(issues.filter(i => i.severity === 'ERROR' && fixedOnNode(i)).map(i => [i.message, i])).values()];
}

export const NODE_ISSUES_TITLE = 'Falta corregir en los nodos de la versión';
export const NODE_ISSUES_NOTICE = 'Estos datos se corrigen en el nodo, en Cadena de valor, no en la configuración del escenario. ' +
  'Al corregir el nodo, el escenario queda listo para simular sin volver a guardarlo.';

/**
 * The notice after saving the configuration. «Guardado como borrador» only when the backend kept it as the draft, and
 * it lists only the configuration's own missing items; node items are published and get their own notice.
 */
export function configurationSaveNotice(state: { draft: unknown; errors: string[]; missing?: ReadinessIssue[] }): { tone: 'warning' | 'success'; text: string } {
  const missing = state.missing ?? state.errors.map(message => ({ section: '', path: '', message, severity: 'ERROR' as const }));
  if (state.draft) {
    const own = missing.filter(i => !fixedOnNode(i));
    return { tone: 'warning', text: 'Guardado como borrador. Falta completar: ' +
      (missingSummary(own) || own.filter(m => m.severity === 'ERROR').map(m => m.message.replace(/\.$/, '')).join('; ')) + '.' };
  }
  const onNodes = nodeIssues(missing).length;
  if (onNodes) return { tone: 'warning', text: 'Configuración económica guardada. Para simular, falta corregir ' +
    (onNodes === 1 ? '1 dato' : onNodes + ' datos') + ' en los nodos de la versión (Cadena de valor).' };
  return { tone: 'success', text: 'Configuración económica guardada. El escenario está listo para simular.' };
}

/** The field checks grouped by section, as before (messages only; the readiness rules are not included). */
export function validateDraft(d: EconomicDraft, nodes: Scenario['nodes']): Record<Section, string[]> {
  const errors: Record<Section, string[]> = { General: [], Inversion: [], Ingresos: [], Costos: [], Impuestos: [] };
  for (const i of draftFieldIssues(d, nodes)) errors[i.section as Section].push(i.message);
  return errors;
}

export type SectionStateLabel = 'Vacío' | 'Incompleto' | 'Completo';
export interface SectionState {
  state: SectionStateLabel;
  /** A blocking item is missing (an empty «Ingresos», «General» or «Impuestos», or any error in the section). */
  blocking: boolean;
  /** How many blocking items are missing in the section. */
  missing: number;
  /** Non-blocking notices of the section (an empty «Inversión» or «Costos»). */
  warnings: number;
}

/** Whether anything was entered in the section. */
function sectionLoaded(section: Section, d: EconomicDraft): boolean {
  switch (section) {
    case 'General': return [d.startYear, d.years, d.wacc].some(v => v.trim() !== '');
    case 'Impuestos': return [d.entityName, d.taxRate].some(v => v.trim() !== '');
    case 'Inversion': return d.assets.length > 0;
    case 'Ingresos': return d.rules.some(r => r.direction === 'INCOME');
    case 'Costos': return d.rules.some(r => r.direction === 'EXPENSE');
  }
}

/**
 * The state of one section for the summary: «Vacío» when nothing was entered, «Incompleto» when something was and a
 * required item is still missing, «Completo» when nothing is missing. An empty «Inversión» or «Costos» does not block.
 */
export function sectionState(section: Section, d: EconomicDraft, issues: ReadinessIssue[]): SectionState {
  const own = issues.filter(i => i.section === section);
  const missing = own.filter(i => i.severity === 'ERROR').length;
  const warnings = own.length - missing;
  if (!sectionLoaded(section, d)) {
    const optional = section === 'Inversion' || section === 'Costos';
    return { state: 'Vacío', blocking: !optional, missing: optional ? 0 : Math.max(missing, 1), warnings };
  }
  return { state: missing ? 'Incompleto' : 'Completo', blocking: missing > 0, missing, warnings };
}

/** How a section's state is toned in the summary: complete is `brand`, a blocking one `danger`, the rest `warn`. */
export type SectionTone = 'brand' | 'warn' | 'danger';
export function sectionTone(s: SectionState): SectionTone {
  if (s.state === 'Completo') return 'brand';
  return s.blocking ? 'danger' : 'warn';
}
/** The worst tone among the sections: the one the whole configuration shows (danger > warn > brand). */
export function configurationTone(states: SectionState[]): SectionTone {
  const tones = states.map(sectionTone);
  return tones.includes('danger') ? 'danger' : tones.includes('warn') ? 'warn' : 'brand';
}
/**
 * The chip of the whole configuration, from the summary's own tones. The words are the existing ones: danger is always
 * «Incompleta» and brand is always «Completa»; on warn (only optional sections empty) the saved configuration's word stays.
 */
export function configurationChipView(tone: SectionTone, savedComplete: boolean): { tone: SectionTone; complete: boolean } {
  return { tone, complete: tone === 'danger' ? false : tone === 'brand' ? true : savedComplete };
}

/** The first blocking message for a field path, to mark the field. */
export function fieldIssue(issues: ReadinessIssue[], path: string): string | undefined {
  return issues.find(i => i.severity === 'ERROR' && i.path === path)?.message;
}

/** «Ingresos (1), General (2)»: the sections with blocking items, in the menu's order. */
export function missingSummary(issues: ReadinessIssue[]): string {
  return sections.map(s => [s, issues.filter(i => i.section === s && i.severity === 'ERROR').length] as const)
    .filter(([, n]) => n > 0).map(([s, n]) => sectionLabels[s] + ' (' + n + ')').join(', ');
}

/** Default commercial unit of a new volume rule: annual quantity in millions of tonnes. */
export const DEFAULT_COMMERCIAL_UNIT = 'Mt';
export const COMMERCIAL_UNIT_HINT = 'Mt = millones de toneladas (cantidad anual)';

export function toConfiguration(d: EconomicDraft): EconomicConfiguration {
  const start = number(d.startYear), years = number(d.years), end = start + years;
  const entity = d.entityId;
  const c: EconomicConfiguration = {
    startYear: start, years, currency: d.currency, wacc: Number((number(d.wacc) / 100).toPrecision(15)),
    taxEntities: [{ id: entity, name: d.entityName, jurisdiction: 'Hypothetical', taxRate: Number((number(d.taxRate) / 100).toPrecision(15)),
      carryLosses: false, openingLoss: 0, lossExpiryYears: null, lossOffsetLimit: 1, taxPaymentLagYears: 0 }],
    ...(d.surplusRoutes?.length ? { surplusRoutes: d.surplusRoutes } : {}),
    boundary: [entity], nodeProfiles: [], adjustments: [], contracts: [], assets: [], taxTreatments: [], conversions: [],
  };
  const profile = (nodeId: string) => {
    let p = c.nodeProfiles.find(p => p.nodeId === nodeId);
    if (!p) { p = { nodeId, ownership: [{ taxEntityId: entity, share: 1 }], rules: [] }; c.nodeProfiles.push(p); }
    return p;
  };
  const treatment = (concept: string, classification: string) => c.taxTreatments.push({
    concept, taxEntityId: entity, validFrom: startDate(start), validTo: endDate(end),
    classification, deductibleFraction: classification === 'DEDUCTIBLE' ? 1 : 0,
  });
  for (const r of d.rules) {
    const rule: EconomicRule = { id: r.id, concept: r.concept, taxEntityId: entity, counterpartyId: null,
      ...(r.driver === 'DISTRIBUTED_VOLUME' ? { distributionTariffs: r.tariffs!.map(t => ({ normal: number(t.normal), surplus: t.surplus === '' ? null : number(t.surplus) })) } : {}),
      direction: r.direction, cashClassification: 'CASH', driver: r.driver, unitValue: number(r.value),
      unit: r.driver === 'FIXED' ? d.currency : r.unit, currency: d.currency,
      validFrom: startDate(number(r.from)), validTo: endDate(number(r.to)),
      occurrences: Array.from({ length: number(r.to) - number(r.from) + 1 }, (_, i) => ({
        recognitionDate: endDate(number(r.from) + i), cashDate: endDate(number(r.from) + i),
      })),
    };
    if (r.driver === 'FIXED') c.adjustments.push(rule);
    else {
      profile(r.nodeId).rules.push(rule);
      if (!c.conversions.some(m => m.nodeId === r.nodeId && m.metric === r.driver)) c.conversions.push({
        nodeId: r.nodeId, metric: r.driver, rawUnit: 'SIMULATOR_UNIT', unit: r.unit, factor: number(r.factor), annualQuantity: null,
      });
    }
    treatment(r.concept, r.direction === 'INCOME' ? 'TAXABLE' : 'DEDUCTIBLE');
  }
  for (const a of d.assets) {
    if (a.nodeId) profile(a.nodeId);
    c.assets.push({ id: a.id, concept: a.concept, nodeId: a.nodeId || null, taxEntityId: entity,
      currency: d.currency, cost: number(a.cost), residualValue: number(a.residual),
      purchaseDate: a.purchase, paymentDate: a.purchase, serviceDate: a.service, usefulLifeMonths: number(a.life) });
    treatment(a.concept, 'CAPITALIZABLE'); treatment(a.concept + '.depreciation', 'DEDUCTIBLE');
  }
  return c;
}

// Compare all fields, including unknown future fields. Arrays here represent sets;
// occurrences remain protected because every date and duplicate participates.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).sort().join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => JSON.stringify(k) + ':' + canonical(v)).join(',') + '}';
  return JSON.stringify(value);
}
export function fromConfiguration(c: EconomicConfiguration): EconomicDraft | null {
  try {
    if (c.taxEntities.length !== 1) return null;
    const entity = c.taxEntities[0];
    const d: EconomicDraft = { startYear: String(c.startYear), years: String(c.years), currency: c.currency,
      wacc: String(Number((c.wacc * 100).toPrecision(15))), entityId: entity.id, entityName: entity.name, taxRate: String(Number((entity.taxRate * 100).toPrecision(15))),
      assets: c.assets.map(a => ({ id: a.id, concept: a.concept, nodeId: a.nodeId ?? '', cost: String(a.cost),
        residual: String(a.residualValue), purchase: a.purchaseDate, service: a.serviceDate, life: String(a.usefulLifeMonths) })), rules: [] };
    if (c.surplusRoutes?.length) d.surplusRoutes = c.surplusRoutes;
    const add = (r: EconomicRule, nodeId: string) => {
      if (!['FIXED', 'OUTPUT_VOLUME', 'EXPORTED_VOLUME', 'DISTRIBUTED_VOLUME'].includes(r.driver) ||
          (r.direction === 'EXPENSE' && r.driver === 'EXPORTED_VOLUME')) throw new Error('Unsupported driver');
      const conversion = c.conversions.find(m => m.nodeId === nodeId && m.metric === r.driver);
      d.rules.push({ id: r.id, concept: r.concept, direction: r.direction, driver: r.driver as Driver,
        ...(r.distributionTariffs ? { tariffs: r.distributionTariffs.map(t => ({ normal: String(t.normal), surplus: t.surplus == null ? '' : String(t.surplus) })) } : {}),
        nodeId, value: String(r.unitValue), unit: conversion?.unit ?? '', factor: String(conversion?.factor ?? ''),
        from: r.validFrom.slice(0, 4), to: r.validTo.slice(0, 4) });
    };
    c.adjustments.forEach(r => add(r, ''));
    c.nodeProfiles.forEach(p => p.rules.forEach(r => add(r, p.nodeId)));
    // Never silently erase contracts, tax policies, timing, ownership or unsupported fields.
    return canonical(toConfiguration(d)) === canonical(c) ? d : null;
  } catch { return null; }
}


/** Explicitly lossy projection for a NEW scenario only; never use to overwrite its source. */
export function createSimpleCopyDraft(c: EconomicConfiguration, nodeIds: Readonly<Record<string, string>> = {}): EconomicDraft {
  const draft = emptyDraft();
  draft.startYear = String(c.startYear); draft.years = String(c.years); draft.currency = c.currency;
  draft.wacc = String(Number((c.wacc * 100).toPrecision(15)));
  if (c.surplusRoutes?.length) draft.surplusRoutes = c.surplusRoutes.map(r => ({ ...r, plantId: nodeIds[r.plantId] ?? r.plantId, consumptionId: nodeIds[r.consumptionId] ?? r.consumptionId }));
  draft.entityName = 'Operadora de la copia simple';
  const rates = new Set(c.taxEntities.map(e => e.taxRate));
  draft.taxRate = rates.size === 1 ? String(Number((c.taxEntities[0].taxRate * 100).toPrecision(15))) : '';
  const concepts = new Set<string>();
  function concept(name: string, asset = false) {
    let candidate = name, suffix = 2;
    while (concepts.has(candidate) || (asset && concepts.has(candidate + '.depreciation'))) candidate = name + ' ' + suffix++;
    concepts.add(candidate); if (asset) concepts.add(candidate + '.depreciation'); return candidate;
  }
  draft.assets = c.assets.map(a => ({id: crypto.randomUUID(), concept: concept(a.concept, true), nodeId: a.nodeId ? nodeIds[a.nodeId] ?? a.nodeId : '',
    cost: String(a.cost), residual: String(a.residualValue), purchase: a.purchaseDate, service: a.serviceDate, life: String(a.usefulLifeMonths)}));
  function add(r: EconomicRule, nodeId: string) {
    if (r.counterpartyId || r.cashClassification !== 'CASH' || !['FIXED','OUTPUT_VOLUME','EXPORTED_VOLUME','DISTRIBUTED_VOLUME'].includes(r.driver) ||
        (r.direction === 'EXPENSE' && r.driver === 'EXPORTED_VOLUME')) return;
    const counts = new Map<number, number>();
    for (const occurrence of r.occurrences) {
      const year = Number(occurrence.recognitionDate.slice(0,4));
      if (year > c.startYear && year <= c.startYear + c.years && occurrence.recognitionDate >= r.validFrom && occurrence.recognitionDate <= r.validTo)
        counts.set(year, (counts.get(year) ?? 0) + 1);
    }
    const spans: {from:number;to:number;count:number}[] = [];
    for (const [year,count] of [...counts].sort(([a],[b])=>a-b)) {
      const prior=spans[spans.length-1];
      if(prior && prior.to+1===year && prior.count===count) prior.to=year;
      else spans.push({from:year,to:year,count});
    }
    const conversion = c.conversions.find(m => m.nodeId === nodeId && m.metric === r.driver);
    for (const span of spans) draft.rules.push({id: crypto.randomUUID(), concept: concept(r.concept), direction: r.direction, driver: r.driver as Driver,
      ...(r.distributionTariffs ? { tariffs: r.distributionTariffs.map(t => ({ normal: String(t.normal * span.count), surplus: t.surplus == null ? '' : String(t.surplus * span.count) })) } : {}),
      nodeId: nodeIds[nodeId] ?? nodeId, value: String(r.unitValue * span.count), unit: conversion?.unit ?? '', factor: String(conversion?.factor ?? ''), from: String(span.from), to: String(span.to)});
  }
  c.adjustments.forEach(r => add(r,''));
  c.nodeProfiles.forEach(p => p.rules.forEach(r => add(r,p.nodeId)));
  c.contracts.forEach(contract => add(contract.revenueRule,contract.deliveryNodeId));
  return draft;
}

/** Issues (errors and notices) that belong to one rule or investment, by the `rules.<id>.` / `assets.<id>.` path prefix. */
function elementIssues(issues: ReadinessIssue[], kind: 'rules' | 'assets', id: string): ReadinessIssue[] {
  return issues.filter(i => i.path.startsWith(kind + '.' + id + '.'));
}
export function ruleIssues(issues: ReadinessIssue[], ruleId: string): ReadinessIssue[] {
  return elementIssues(issues, 'rules', ruleId);
}
/** The issues of one investment (`assets.<id>.…`). */
export function assetIssues(issues: ReadinessIssue[], assetId: string): ReadinessIssue[] {
  return elementIssues(issues, 'assets', assetId);
}

/** Which rules start expanded: only those with an error or notice. Everything else starts collapsed. */
export function initialExpandedRules(rules: { id: string }[], issues: ReadinessIssue[]): Record<string, boolean> {
  return Object.fromEntries(rules.filter(r => ruleIssues(issues, r.id).length > 0).map(r => [r.id, true]));
}
/** The same for investments. */
export function initialExpandedAssets(assets: { id: string }[], issues: ReadinessIssue[]): Record<string, boolean> {
  return Object.fromEntries(assets.filter(a => assetIssues(issues, a.id).length > 0).map(a => [a.id, true]));
}
/** Incomes, costs and investments share one map (their ids never collide): the ones with an issue start expanded. */
export function initialExpandedBlocks(d: { rules: { id: string }[]; assets: { id: string }[] }, issues: ReadinessIssue[]): Record<string, boolean> {
  return { ...initialExpandedRules(d.rules, issues), ...initialExpandedAssets(d.assets, issues) };
}
