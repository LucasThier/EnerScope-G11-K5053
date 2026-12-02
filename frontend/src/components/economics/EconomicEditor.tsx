import { DistributionEditor } from './DistributionEditor';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sections, sectionLabels, draftIssues, issuesReady, configurationReady, sectionState, fieldIssue, nodesForDriver, unlistedAssetNodeId, assetNodeFilterValue, MISSING_NODE_OPTION, changeRuleDriver, COMMERCIAL_UNIT_HINT, ruleIssues, assetIssues, initialExpandedBlocks, sectionTone } from '../../utils/economicDraft';
import type { EconomicDraft, RuleDraft, AssetDraft, Section, ReadinessNode, SectionState } from '../../utils/economicDraft';
import { Card } from '../ui/Card';
import { CollapsibleBlock } from './CollapsibleBlock';
import { Button } from '../ui/Button';
import { FilterSelect } from '../ui/FilterSelect';
import { SelectField, TextField } from './denseFields';
import { blockHeading } from '../ui/headingClasses';
import { textLinkClasses } from '../ui/linkClasses';
import { chipClasses } from '../ui/chipClasses';
import { focusRing } from '../ui/focusClasses';
import { AlertIcon, CheckIcon, LayersIcon } from '../ui/icons';
import { sectionNavClasses } from '../ui/sectionNavClasses';

export const assumptions = 'Una entidad con participación del 100 %. Régimen hipotético: ingresos gravados, costos deducibles y depreciación lineal. Sin traslado de pérdidas. Cobros, pagos operativos e impuestos al cierre del mismo año. Sin inflación, financiamiento, cambio de moneda ni cobro automático del residual. Los costos físicos existentes no se importan.';

/** How the summary words a section's state; «Vacío» of an optional section is a notice, not a blocker. */
function stateText(s: SectionState): string {
  if (s.state === 'Vacío') return s.blocking ? 'Vacío · obligatorio' : 'Vacío · opcional';
  return s.missing ? s.state + ' · ' + s.missing + (s.missing === 1 ? ' faltante' : ' faltantes') : s.state;
}

/** What sits inside the big box is flat: the box carries the shadow, these only a soft edge. */
const innerPanelEdge = 'rounded-card border border-ink-100';
const innerPanel = innerPanelEdge + ' self-start p-5';
/**
 * Two columns while each field has at least 13rem of the panel (by the panel's width, not the screen's), one when it
 * does not: the column minimum is half the row, so it never makes three. On a very wide panel the grid stops at 46rem (to
 * the left of the panel): the columns fill the box, only the fields do not stretch.
 */
const fieldGrid = 'grid max-w-[46rem] gap-x-4 gap-y-3 grid-cols-[repeat(auto-fit,minmax(max(13rem,calc(50%_-_0.5rem)),1fr))]';

export function EconomicEditor({ draft: d, onChange, nodes, connections = [], disabled, save, busy, dirty, discard, saveOnly = false, highlight = false, actionsSlot, focusSignal = 0 }: {
  /** Bumps after a save or a discard: the focus goes to the section title (a disabled button cannot keep it). */
  focusSignal?: number;
  /** Where the save/discard buttons go (the page header). */
  actionsSlot?: HTMLElement | null;
  draft: EconomicDraft; onChange: (d: EconomicDraft) => void; nodes: ReadinessNode[];
  connections?: { plantId: string; consumptionId: string }[];
  saveOnly?: boolean;
  /** Mark the missing fields from the start (a draft was recovered or just saved with missing items). */
  highlight?: boolean;
  disabled: boolean; save: (simulate: boolean) => void; busy: boolean; dirty: boolean; discard: () => void;
}) {
  const [replacingRule, setReplacingRule] = useState<string>();
  const [distributionOpen, setDistributionOpen] = useState(!!d.surplusRoutes?.length || d.rules.some(r => r.driver === 'DISTRIBUTED_VOLUME'));
  const [section, setSection] = useState<Section>('General');
  const [assetNodeFilterRaw, setAssetNodeFilter] = useState('*');
  const assetNodeFilter = assetNodeFilterValue(nodes, assetNodeFilterRaw);
  const visibleAssets = d.assets.map((asset, index) => ({ asset, index })).filter(({ asset }) => assetNodeFilter === '*' || asset.nodeId === assetNodeFilter);
  const [attemptedSimulation, setAttemptedSimulation] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focusSignal > 0) titleRef.current?.focus(); }, [focusSignal]);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const issues = draftIssues(d, nodes);
  const valid = issuesReady(issues);
  const states = Object.fromEntries(sections.map(s => [s, sectionState(s, d, issues)])) as Record<Section, SectionState>;
  // Fields are marked once the person tried to save or simulate, or when the screen asks (a recovered draft).
  // Which income, investment and cost blocks are expanded. Local only: it is rebuilt from the issues when a save or discard settles.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => initialExpandedBlocks(d, issues));
  const wasDirty = useRef(dirty);
  useEffect(() => {
    if (wasDirty.current && !dirty) setExpanded(initialExpandedBlocks(d, issues));
    wasDirty.current = dirty;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);
  const showMarks = highlight || attemptedSave || attemptedSimulation;
  const mark = (path: string) => showMarks ? fieldIssue(issues, path) : undefined;
  const field = (key: 'startYear' | 'years' | 'currency' | 'wacc' | 'entityName' | 'taxRate', label: string) =>
    <TextField label={label} value={d[key]} error={mark(key)} onChange={e => onChange({ ...d, [key]: e.target.value })} />;
  const updateRule = (r: RuleDraft) => {
    // A node/metric has exactly one conversion, shared across income and expense.
    onChange({ ...d, rules: d.rules.map(old => old.id === r.id ? r :
      r.driver !== 'FIXED' && old.nodeId === r.nodeId && old.driver === r.driver
        ? { ...old, unit: r.unit, factor: r.factor } : old) });
  };
  const addRule = () => {
    const id = crypto.randomUUID();
    setExpanded(old => ({ ...old, [id]: true }));
    onChange({ ...d, rules: [...d.rules, {
    id, concept: '', direction: section === 'Ingresos' ? 'INCOME' : 'EXPENSE',
    driver: 'FIXED', nodeId: '', value: '', unit: '', factor: '',
    from: String(Number(d.startYear) + 1), to: String(Number(d.startYear) + Number(d.years)),
  }] });
  };
  const addAsset = () => { const id = crypto.randomUUID(); setExpanded(old => ({ ...old, [id]: true })); onChange({ ...d, assets: [...d.assets, {
    id, concept: '', nodeId: nodes.some(n => n.id === assetNodeFilter) ? assetNodeFilter : '', cost: '', residual: '0',
    purchase: d.startYear + '-12-31', service: String(Number(d.startYear) + 1) + '-01-01', life: '',
  }] }); };
  const nodeOptions = <>{nodes.map(n => <option key={n.id} value={n.id}>{n.name} · {n.type}</option>)}</>;
  // The buttons live in the page header (`actionsSlot`, a portal): state and handlers stay here. `undefined` = no
  // slot given (the editor alone): they render in place; `null` = the slot is not mounted yet: nothing for a frame.
  const actionButtons = (<>
      <Button variant="secondary" disabled={disabled || !dirty || busy} onClick={discard}>Descartar cambios</Button>
      <Button variant={saveOnly ? 'primary' : 'secondary'} disabled={disabled || busy || !dirty} onClick={() => { setAttemptedSave(true); save(false); }}>Guardar</Button>
      {!saveOnly && <Button loading={busy} disabled={disabled || busy} onClick={() => {
          setAttemptedSimulation(true);
          if (!valid) { setAssetNodeFilter('*'); setSection(sections.find(s => states[s].blocking) ?? 'General'); return; }
          save(true);
        }}>Guardar y simular</Button>}
  </>);
  const actionBar = actionsSlot === undefined
    ? <div role="group" aria-label="Acciones del formulario" className="flex flex-wrap justify-end gap-3">{actionButtons}</div>
    : actionsSlot && createPortal(<div role="group" aria-label="Acciones del formulario" className="flex flex-wrap items-center gap-3">{actionButtons}</div>, actionsSlot);
  return <div className="space-y-6">
    {actionBar}
    {/* The fourth box, the main one: same Card, accent and title as the three above it. What it holds is flat (no shadow, soft border). */}
    <Card padded={false} className="min-w-0 border-t-2 border-t-brand-800 p-5">
    <div className="flex items-center gap-3"><span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand-100 text-brand-900"><LayersIcon className="h-5 w-5" /></span>
      <h2 ref={titleRef} tabIndex={-1} className={`${blockHeading} focus:outline-none`}>Configuración económica</h2></div>
    <div className="mt-4 grid gap-4 xl:grid-cols-[9rem_minmax(0,5fr)_minmax(18rem,3fr)]">
      <nav aria-label="Secciones de configuración" className="flex flex-wrap gap-2 xl:flex-col">{sections.map(s =>
        <button key={s} type="button" onClick={() => setSection(s)} aria-current={section === s ? 'page' : undefined}
          className={sectionNavClasses(section === s)}>{sectionLabels[s]}</button>)}</nav>
      <div className={innerPanel}><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className={blockHeading}>{sectionLabels[section]}</h2>
        {section === 'Inversion' && <div className="mx-auto w-full min-w-0 sm:w-auto sm:max-w-full"><FilterSelect label="Filtrar inversiones por nodo" value={assetNodeFilter} onChange={setAssetNodeFilter} options={[
          { value: '*', label: 'Todos los nodos' }, { value: '', label: 'General del escenario (sin nodo)' },
          ...nodes.map(n => ({ value: n.id, label: n.name + ' · ' + n.type }))]} /></div>}</div>
        <fieldset disabled={disabled || busy} className="min-w-0 space-y-4 disabled:opacity-75">
          {section === 'General' && <><div className={fieldGrid}>{field('startYear', 'Año de inversión')}{field('years', 'Años operativos')}
            <SelectField label="Moneda" value={d.currency} onChange={e => onChange({ ...d, currency: e.target.value })}>{Intl.supportedValuesOf('currency').map(c => <option key={c}>{c}</option>)}</SelectField>
            {field('wacc', 'WACC anual (%)')}</div><p className="text-sm text-ink-500">La inversión corresponde al período 0. La operación comienza el año siguiente y abarca {d.years || '…'} años.</p></>}
          {section === 'Impuestos' && <>{field('entityName', 'Nombre de la entidad')}{field('taxRate', 'Tasa de impuesto (%)')}</>}
          {section === 'Inversion' && <>
            <p className="text-sm text-ink-500">La compra y el pago se registran en la misma fecha. La depreciación comienza al poner el activo en servicio.</p>
            {visibleAssets.map(({ asset: a, index: i }) => {
              const update = (patch: Partial<AssetDraft>) => onChange({ ...d, assets: d.assets.map(old => old.id === a.id ? { ...a, ...patch } : old) });
              const own = assetIssues(issues, a.id);
              const nodeLabel = !a.nodeId ? 'General del escenario' : unlistedAssetNodeId(nodes, a.nodeId) ? MISSING_NODE_OPTION : (nodes.find(n => n.id === a.nodeId)?.name ?? '');
              return <CollapsibleBlock key={a.id} id={a.id} title={'Activo ' + (i + 1)} open={!!expanded[a.id]} issues={own}
                onToggle={() => setExpanded(old => ({ ...old, [a.id]: !expanded[a.id] }))}
                summary={[a.concept, nodeLabel, a.cost ? 'Importe (' + d.currency + '): ' + a.cost : ''].filter(Boolean).join(' · ')}
                action={<Button variant="ghost" onClick={() => onChange({ ...d, assets: d.assets.filter(old => old.id !== a.id) })}>Quitar</Button>}>
                <TextField label="Concepto" maxLength={107} value={a.concept} error={mark('assets.' + a.id + '.concept')} onChange={e => update({ concept: e.target.value })} />
                <SelectField label="Nodo (opcional)" value={a.nodeId} error={mark('assets.' + a.id + '.nodeId')} onChange={e => update({ nodeId: e.target.value })}><option value="">General del escenario</option>{unlistedAssetNodeId(nodes, a.nodeId) && <option value={a.nodeId} disabled>{MISSING_NODE_OPTION}</option>}{nodeOptions}</SelectField>
                <div className={fieldGrid}>
                  <TextField label={'Importe (' + d.currency + ')'} value={a.cost} error={mark('assets.' + a.id + '.cost')} onChange={e => update({ cost: e.target.value })} />
                  <TextField label="Valor residual" value={a.residual} onChange={e => update({ residual: e.target.value })} />
                  <TextField label="Compra y pago" type="date" value={a.purchase} error={mark('assets.' + a.id + '.purchase')} onChange={e => update({ purchase: e.target.value })} />
                  <TextField label="Puesta en servicio" type="date" value={a.service} error={mark('assets.' + a.id + '.service')} onChange={e => update({ service: e.target.value })} />
                  <TextField label="Vida útil (meses)" value={a.life} error={mark('assets.' + a.id + '.life')} onChange={e => update({ life: e.target.value })} />
                </div></CollapsibleBlock>;
            })}
            {!!d.assets.length && !visibleAssets.length && <p className="text-sm text-ink-500">No hay inversiones asociadas a este nodo.</p>}
            {!d.assets.length && <p className="text-sm text-ink-500">No agregaste activos. Sin inversión inicial neta, el recupero puede no aplicar.</p>}
            <Button variant="secondary" onClick={addAsset}>Agregar activo</Button>
          </>}
          {(section === 'Ingresos' || section === 'Costos') && <>
            {section === 'Ingresos' && <><Button variant="secondary" onClick={() => { setReplacingRule(undefined); setDistributionOpen(!distributionOpen); }} aria-expanded={distributionOpen}>Por volumen distribuido</Button>
              {distributionOpen && <DistributionEditor replacingRule={replacingRule} onReplaced={() => setReplacingRule(undefined)} draft={d} nodes={nodes} connections={connections} onChange={onChange}/>}</>}
            {d.rules.filter(r => r.driver !== 'DISTRIBUTED_VOLUME' && r.direction === (section === 'Ingresos' ? 'INCOME' : 'EXPENSE')).map((r, i) => {
              const update = (patch: Partial<RuleDraft>) => updateRule({ ...r, ...patch });
              const eligibleNodes = nodesForDriver(nodes, r.driver);
              const selectedNodeIsEligible = eligibleNodes.some(n => n.id === r.nodeId);
              const changeSource = (patch: Partial<RuleDraft>) => {
                const next = { ...r, ...patch };
                const shared = d.rules.find(old => old.id !== r.id && old.nodeId === next.nodeId && old.driver === next.driver);
                updateRule(shared ? { ...next, unit: shared.unit, factor: shared.factor } : next);
              };
              const isOpen = !!expanded[r.id];
              const own = ruleIssues(issues, r.id);
              const modalityLabel = { FIXED: 'Monto anual fijo', OUTPUT_VOLUME: 'Por volumen producido', EXPORTED_VOLUME: 'Por volumen exportado', DISTRIBUTED_VOLUME: 'Por volumen distribuido' }[r.driver];
              const valueLabel = (r.driver === 'FIXED' ? 'Monto anual' : 'Tarifa por unidad') + ' (' + d.currency + ')';
              const title = (section === 'Ingresos' ? 'Ingreso' : 'Costo') + ' ' + (i + 1);
              return <CollapsibleBlock key={r.id} id={r.id} title={title} open={isOpen} issues={own}
                onToggle={() => setExpanded(old => ({ ...old, [r.id]: !isOpen }))}
                summary={[r.concept, modalityLabel, r.value ? valueLabel + ': ' + r.value : ''].filter(Boolean).join(' · ')}
                action={<Button variant="ghost" onClick={() => onChange({ ...d, rules: d.rules.filter(old => old.id !== r.id) })}>Quitar</Button>}>
                <TextField label="Concepto" maxLength={120} value={r.concept} error={mark('rules.' + r.id + '.concept')} onChange={e => update({ concept: e.target.value })} />
                <SelectField label="Modalidad" value={r.driver} onChange={e => {
                    if (e.target.value === 'DISTRIBUTED_VOLUME') {
                      setDistributionOpen(true);
                      setReplacingRule(r.id);
                    } else changeSource(changeRuleDriver(r, e.target.value as RuleDraft['driver'], nodes));
                  }}>
                  <option value="FIXED">Monto anual fijo</option><option value="OUTPUT_VOLUME">Por volumen producido</option>
                  {section === 'Ingresos' && <><option value="EXPORTED_VOLUME">Por volumen exportado</option><option value="DISTRIBUTED_VOLUME">Por volumen distribuido</option></>}
                </SelectField>
                {r.driver !== 'FIXED' && <><SelectField label="Nodo" value={selectedNodeIsEligible ? r.nodeId : ''} error={mark('rules.' + r.id + '.nodeId')} onChange={e => changeSource({ nodeId: e.target.value })}><option value="">Seleccioná un nodo</option>{eligibleNodes.map(n => <option key={n.id} value={n.id}>{n.name} · {n.type === 'LNG_CAMER' ? 'Buque' : n.type}</option>)}</SelectField>
                  {r.driver === 'EXPORTED_VOLUME' && !eligibleNodes.length && <p role="status" className="text-sm text-ink-600">Este escenario no tiene buques para calcular ingresos por exportación.</p>}
                  {r.driver === 'EXPORTED_VOLUME' && !!r.nodeId && !selectedNodeIsEligible && <p role="alert" className="text-sm text-ink-600">El nodo guardado no es un buque disponible. Seleccioná uno antes de simular. Podés guardar el borrador.</p>}
                  <TextField label="Unidad comercial" value={r.unit} hint={COMMERCIAL_UNIT_HINT} error={mark('rules.' + r.id + '.unit')} onChange={e => update({ unit: e.target.value })} />
                  <TextField label="Unidades comerciales por unidad del simulador" value={r.factor} onChange={e => update({ factor: e.target.value })} />
                  <p className="text-sm text-ink-500">Conversión compartida por todas las reglas de este nodo y volumen. Se utiliza el volumen anual simulado; exportación corresponde a la salida del buque.</p></>}
                <TextField label={(r.driver === 'FIXED' ? 'Monto anual' : 'Tarifa por unidad') + ' (' + d.currency + ')'} value={r.value} error={mark('rules.' + r.id + '.value')} onChange={e => update({ value: e.target.value })} />
                <div className={fieldGrid}><TextField label="Desde el año" value={r.from} error={mark('rules.' + r.id + '.from')} onChange={e => update({ from: e.target.value })} /><TextField label="Hasta el año" value={r.to} onChange={e => update({ to: e.target.value })} /></div>
                <p className="text-sm text-ink-500">Reconocimiento y {section === 'Ingresos' ? 'cobro' : 'pago'} al cierre de cada año de aplicación.</p>
              </CollapsibleBlock>;
            })}
            <Button variant="secondary" onClick={addRule}>Agregar {section === 'Ingresos' ? 'ingreso' : 'costo'}</Button>
          </>}
        </fieldset>
      </div>
      <div className={innerPanelEdge + ' min-w-0 p-5'}><h2 className={blockHeading}>Resumen de la configuración</h2>
        <ul className="mt-4 divide-y divide-ink-100 text-sm">{sections.map(s => <li key={s}>
          <button aria-label={sectionLabels[s] + ': ' + stateText(states[s])} onClick={() => setSection(s)}
            className={`flex min-h-11 w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-control px-2 py-1.5 text-left font-semibold text-ink-800 transition-colors hover:bg-ink-50 motion-reduce:transition-none ${focusRing}`}>
            <span className="min-w-0 break-words">{sectionLabels[s]}</span>
            <span className={chipClasses(sectionTone(states[s]), true)}>{states[s].state === 'Completo' ? <CheckIcon className="h-3.5 w-3.5 shrink-0" /> : <AlertIcon className="h-3.5 w-3.5 shrink-0" />}{stateText(states[s])}</span></button></li>)}</ul>
        <div className="mt-4 space-y-3 text-sm text-ink-600">{sections.filter(s => issues.some(i => i.section === s)).map(s => <div key={s}>
          <button aria-label={'Revisar ' + sectionLabels[s]} className={textLinkClasses('inherit', true)} onClick={() => setSection(s)}>{sectionLabels[s]}</button>
          <ul className="mt-1 space-y-2">{[...new Map(issues.filter(i => i.section === s).map(i => [i.severity + i.message, i])).values()].map(i =>
            <li key={i.severity + i.message} className={i.severity === 'WARNING' ? 'text-warn-800' : undefined}>{i.severity === 'WARNING' ? 'Aviso: ' : ''}{i.message}</li>)}</ul></div>)}</div>
        {!valid && <p className="mt-4 text-sm text-ink-500">{configurationReady(issues)
          ? 'Podés guardar la configuración. Para simular, corregí los nodos señalados en Cadena de valor (se corrigen en el nodo, no acá).'
          : 'Podés guardar el borrador. Para simular, completá los datos faltantes.'}</p>}
      </div>
    </div>
    {attemptedSimulation && !valid && <div className={'mt-4 p-4 text-sm text-ink-700 ' + innerPanelEdge}><p role="alert">No se ejecutó la simulación. Revisá los faltantes del resumen; abrimos la primera sección incompleta. Podés guardar el borrador para continuar después.</p></div>}
    </Card>
  </div>;
}
