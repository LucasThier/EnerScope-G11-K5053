import { Button } from '../ui/Button';
import { TextField } from '../ui/TextField';
import type { EconomicDraft, ReadinessNode, RuleDraft } from '../../utils/economicDraft';
import type { SurplusRoute } from '../../types/economics';

const seasons = ['Verano', 'Otoño', 'Invierno', 'Primavera'];
type Connection = Pick<SurplusRoute, 'plantId' | 'consumptionId'>;

export function DistributionEditor({ draft, nodes, connections, onChange, replacingRule, onReplaced }: {
  replacingRule?: string; onReplaced: () => void;
  draft: EconomicDraft; nodes: ReadinessNode[]; connections: Connection[]; onChange: (d: EconomicDraft) => void;
}) {
  const consumers = nodes.filter(n => n.type === 'INTERNAL_CONSUMPTION' || n.type === 'INDUSTRIAL_CONSUMPTION');
  const routes = draft.surplusRoutes ?? [];
  function setRoute(edge: Connection, quota: number | null) {
    const rest = routes.filter(r => r.plantId !== edge.plantId || r.consumptionId !== edge.consumptionId);
    onChange({ ...draft, surplusRoutes: quota === null ? rest : [...rest, { ...edge, normalQuota: quota }] });
  }
  function enable(node: ReadinessNode) {
    const previous = draft.rules.find(r => r.id === replacingRule);
    const retained = draft.rules.filter(r => r !== previous);
    const base = previous?.concept || 'Distribución · ' + node.name.slice(0, 89);
    let concept = base;
    for (let i = 2; retained.some(r => r.concept === concept); i++) concept = base + ' (' + i + ')';
    const tariffs = Array.from({ length: node.type === 'INTERNAL_CONSUMPTION' ? 4 : 1 }, () => ({ normal: previous?.value ?? '', surplus: '' }));
    onChange({ ...draft, rules: [...retained, { id: previous?.id ?? crypto.randomUUID(), concept, direction: 'INCOME', driver: 'DISTRIBUTED_VOLUME',
      nodeId: node.id, unit: previous?.unit || 'unidad de gas', factor: previous?.factor || '1', from: previous?.from ?? String(Number(draft.startYear) + 1),
      to: previous?.to ?? String(Number(draft.startYear) + Number(draft.years)), value: tariffs[0].normal, tariffs }] });
    onReplaced();
  }
  function update(row: RuleDraft, patch: Partial<RuleDraft>) {
    onChange({ ...draft, rules: draft.rules.map(r => r.id === row.id ? { ...r, ...patch } : r) });
  }
  return <div className="space-y-4">
    {replacingRule && <p>Elegí un consumo para aplicar esta modalidad al ingreso seleccionado.</p>}
    {!consumers.length && <p>El escenario no tiene nodos de consumo.</p>}
    {consumers.map(node => {
      const rules = draft.rules.filter(r => r.driver === 'DISTRIBUTED_VOLUME' && r.nodeId === node.id);
      return <fieldset key={node.id} className="space-y-3 rounded-lg border border-ink-100 p-4">
        <legend className="font-semibold">{node.name}</legend>
        <label><input type="checkbox" checked={!!rules.length} onChange={e => e.target.checked ? enable(node) :
          onChange({ ...draft, rules: draft.rules.filter(r => !rules.includes(r)) })}/> Facturar volumen distribuido</label>
        {rules.map(row => <div className="space-y-3" key={row.id}>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Concepto" value={row.concept} onChange={e => update(row, { concept: e.target.value })}/>
            <TextField label="Unidad comercial" value={row.unit} onChange={e => update(row, { unit: e.target.value })}/>
            <TextField label="Unidades comerciales por unidad de gas" value={row.factor} onChange={e => update(row, { factor: e.target.value })}/>
            <TextField label="Desde el año" value={row.from} onChange={e => update(row, { from: e.target.value })}/>
            <TextField label="Hasta el año" value={row.to} onChange={e => update(row, { to: e.target.value })}/>
          </div>
          {row.tariffs?.map((tariff, i) => {
            function price(kind: 'normal' | 'surplus', value: string) {
              const tariffs = row.tariffs!.map((t, j) => i === j ? { ...t, [kind]: value } : t);
              update(row, { tariffs, value: tariffs[0].normal });
            }
            return <fieldset key={i} className="grid gap-2 sm:grid-cols-2"><legend>{row.tariffs!.length === 4 ? seasons[i] : 'Todo el año'}</legend>
              <TextField label={'Tarifa normal (' + draft.currency + '/unidad)'} value={tariff.normal} onChange={e => price('normal', e.target.value)}/>
              <TextField label="Tarifa de excedente" hint="Vacía aplica la tarifa normal. Cero indica entrega sin cargo." value={tariff.surplus} onChange={e => price('surplus', e.target.value)}/>
            </fieldset>;
          })}
        </div>)}
        {connections.filter(e => e.consumptionId === node.id).map(edge => {
          const plant = nodes.find(n => n.id === edge.plantId);
          if (!plant || !['TREATMENT_PLANT','GROUND_LIQUEFACTION_PLANT','FLNG_UNIT'].includes(plant.type)) return null;
          const route = routes.find(r => r.plantId === plant.id && r.consumptionId === node.id);
          return <div key={plant.id} className="space-y-2"><label><input type="checkbox" checked={!!route}
            onChange={e => setRoute(edge, e.target.checked ? 0 : null)}/> Recibir excedentes de {plant.name}</label>
            {route && plant.type === 'TREATMENT_PLANT' && <TextField type="number" min="0" step="any" label="Cupo normal desde esta planta (unidades de gas/h)"
              value={String(route.normalQuota)} onChange={e => setRoute(edge, Math.max(0, Number(e.target.value)))}/>}</div>;
        })}
      </fieldset>;
    })}
    {routes.filter(route => !connections.some(e => e.plantId === route.plantId && e.consumptionId === route.consumptionId)).map(route =>
      <Button key={route.plantId + route.consumptionId} variant="secondary" onClick={() => setRoute(route, null)}>Quitar desvío sin conexión disponible</Button>)}
    {draft.rules.filter(r => r.driver === 'DISTRIBUTED_VOLUME' && !consumers.some(n => n.id === r.nodeId)).map(r =>
      <Button key={r.id} variant="secondary" onClick={() => onChange({ ...draft, rules: draft.rules.filter(x => x.id !== r.id) })}>Quitar ingreso de consumo no disponible · {r.concept}</Button>)}
  </div>;
}
