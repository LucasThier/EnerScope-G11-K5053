import { useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from '../../hooks/useTheme';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/SelectField';
import { TextField } from '../ui/TextField';
import { NodeIcon } from './nodeIcons';
import {
  NODE_STATES,
  NODE_STATE_LABELS,
  NODE_TYPE_SPECS,
  verticalColor,
  defaultBaseValues,
  operationalFields,
  specForType,
  type NodeBaseValues,
  type NodeTypeSpec,
} from './nodeCatalog';
import type { NodeState, NodeType } from '../../types/diagram';

export interface NodeFormInitial {
  type: NodeType;
  base: NodeBaseValues;
  typeFields: Record<string, number>;
}

interface NodeFormPanelProps {
  mode: 'create' | 'edit';
  busy: boolean;
  initial?: NodeFormInitial;
  /** Pre-selects the type on create (e.g. dropped/clicked from the palette). */
  initialType?: NodeType;
  onSubmit: (
    spec: NodeTypeSpec,
    base: NodeBaseValues,
    typeFields: Record<string, number>,
  ) => Promise<void>;
  onClose: () => void;
  /** Told whether anything differs from how the form opened, so the page can ask before losing it. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Create or edit a node. On edit the type is fixed; on create it is chosen. */
export function NodeFormPanel({
  mode,
  busy,
  initial,
  initialType,
  onSubmit,
  onClose,
  onDirtyChange,
}: NodeFormPanelProps) {
  const [type, setType] = useState<NodeType>(initial?.type ?? initialType ?? 'WELL');
  const [base, setBase] = useState<NodeBaseValues>(initial?.base ?? { ...defaultBaseValues() });
  // Keep editable text until submission so clearing a number does not immediately restore zero.
  const [numericBase, setNumericBase] = useState({
    lifespanInMonths: initial ? String(initial.base.lifespanInMonths) : '',
    maintenanceIntervalInDays: String(initial?.base.maintenanceIntervalInDays ?? defaultBaseValues().maintenanceIntervalInDays),
    maintenanceDuration: initial ? String(initial.base.maintenanceDuration) : '',
    wastePercentage: initial ? String(initial.base.wastePercentage) : '',
  });
  // The start-up date is shown as a day; the stored instant is only replaced when the person picks another day.
  const [startupDay, setStartupDay] = useState(initial?.base.startupDate?.slice(0, 10) ?? '');
  const [typeFields, setTypeFields] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initial?.typeFields ?? {}).map(([key,value]) => [key,String(value)])),
  );
  const { resolved } = useTheme();
  const panelRef = useRef<HTMLDivElement>(null);
  // Opening the form moves the focus to its first editable field (the type is fixed on edit).
  useEffect(() => {
    panelRef.current
      ?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')
      ?.focus();
  }, []);

  const [declineType, setDeclineType] = useState<import('../../types/diagram').DeclineDistribution['type']>(initial?.base.declineCurve?.type ?? 'CONSTANT');
  const [declineA, setDeclineA] = useState(String(initial?.base.declineCurve?.val_a ?? initial?.typeFields.declineCurve ?? ''));
  const [declineB, setDeclineB] = useState(String(initial?.base.declineCurve?.val_b ?? ''));
  const a = Number(declineA), b = Number(declineB);
  const validDecline = type !== 'WELL' || (declineA.trim() !== '' && Number.isFinite(a)
    && (declineType === 'NORMAL' || (a >= 0 && a <= 100))
    && (declineType === 'CONSTANT' || (declineB.trim() !== '' && Number.isFinite(b)
      && (declineType === 'NORMAL' ? b > 0 : b > a && b <= 100))));

  // Unsaved changes: anything that differs from the values the form opened with.
  const snapshot = JSON.stringify([type, base, numericBase, startupDay, typeFields, declineType, declineA, declineB]);
  const [openedWith] = useState(snapshot);
  const dirty = snapshot !== openedWith;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const spec = useMemo(() => specForType(type), [type]);
  const color = verticalColor(resolved, spec?.vertical);
  // REMOVED is set by deleting a node, not chosen here; only expose it so an
  // already-removed node's state still renders while editing.
  const stateOptions: NodeState[] =
    base.state === 'REMOVED' ? ['REMOVED', ...NODE_STATES] : NODE_STATES;

  function num(v: string): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  async function submit() {
    if (!spec || !base.name.trim() || !validDecline) return;
    await onSubmit(spec, { ...base,
      ...(type === 'WELL' ? { declineCurve: { type: declineType, val_a: a, val_b: declineType === 'CONSTANT' ? null : b } } : {}),
      lifespanInMonths: num(numericBase.lifespanInMonths),
      maintenanceIntervalInDays: num(numericBase.maintenanceIntervalInDays),
      maintenanceDuration: num(numericBase.maintenanceDuration),
      wastePercentage: num(numericBase.wastePercentage),
      startupDate: startupDay && startupDay !== initial?.base.startupDate?.slice(0, 10)
        ? startupDay + 'T00:00:00Z'
        : initial?.base.startupDate ?? null,
    }, Object.fromEntries(Object.entries(typeFields).map(([key,value]) => [key,num(value)])));
    // Saved: nothing is left to lose, so closing must not ask.
    onDirtyChange?.(false);
    onClose();
  }

  return (
    <div ref={panelRef} className="flex max-h-full flex-col gap-3 overflow-y-auto p-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-700">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md text-on-accent"
            style={{ background: color }}
          >
            <NodeIcon type={type} className="h-4 w-4" />
          </span>
          {mode === 'create' ? 'Agregar nodo' : 'Editar nodo'}
        </h3>
        <Button variant="link" onClick={onClose} className="text-xs">
          Cerrar
        </Button>
      </div>

      <SelectField
        id="node-form-type"
        label="Tipo"
        value={type}
        disabled={mode === 'edit'}
        onChange={(e) => {
          setType(e.target.value as NodeType);
          setTypeFields({});
        }}
      >
        {NODE_TYPE_SPECS.map((s) => (
          <option key={s.type} value={s.type}>
            {s.label}
          </option>
        ))}
      </SelectField>

      <TextField
        label="Nombre"
        value={base.name}
        onChange={(e) => setBase((b) => ({ ...b, name: e.target.value }))}
        placeholder="p. ej., Pozo Norte 1"
      />

      <SelectField
        id="node-form-state"
        label="Estado"
        value={base.state}
        onChange={(e) => setBase((b) => ({ ...b, state: e.target.value as NodeState }))}
      >
        {stateOptions.map((s) => (
          <option key={s} value={s}>
            {NODE_STATE_LABELS[s]}
          </option>
        ))}
      </SelectField>

      <p className="text-xs text-ink-500">La configuración económica se edita en Escenarios.</p>

      <div className="grid grid-cols-2 gap-2">
        <TextField
          label="Vida útil (meses)"
          type="number"
          value={numericBase.lifespanInMonths}
          onChange={(e) => setNumericBase((b) => ({ ...b, lifespanInMonths: e.target.value }))}
        />
        <TextField
          label="Intervalo de mantenimiento (días)"
          type="number"
          value={numericBase.maintenanceIntervalInDays}
          onChange={(e) => setNumericBase((b) => ({ ...b, maintenanceIntervalInDays: e.target.value }))}
        />
        <TextField
          label="Duración del mantenimiento (horas)"
          type="number"
          value={numericBase.maintenanceDuration}
          onChange={(e) => setNumericBase((b) => ({ ...b, maintenanceDuration: e.target.value }))}
        />
        <TextField
          label="Pérdidas (%)"
          type="number"
          step="any"
          value={numericBase.wastePercentage}
          onChange={(e) => setNumericBase((b) => ({ ...b, wastePercentage: e.target.value }))}
        />
      </div>
      <TextField
        label="Puesta en marcha"
        type="date"
        value={startupDay}
        onChange={(e) => setStartupDay(e.target.value)}
      />
      <p className="text-xs text-ink-500">Una fecha ya cargada se puede cambiar, pero no borrar desde acá.</p>

      {spec && operationalFields(spec).length > 0 && (
        <div className="flex flex-col gap-2 border-t border-ink-100 pt-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            Parámetros de {spec.label}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {operationalFields(spec).filter(f => f.key !== 'declineCurve').map((f) => (
              <TextField
                key={f.key}
                label={f.label}
                type="number"
                step="any"
                value={typeFields[f.key] ?? ''}
                onChange={(e) =>
                  setTypeFields((prev) => ({ ...prev, [f.key]: e.target.value }))
                }
              />
            ))}
          </div>
        </div>
      )}

      {type === 'WELL' && <fieldset className="flex flex-col gap-2 border-t border-ink-100 pt-3">
        <legend className="text-sm font-medium">Curva de declinación</legend>
        <SelectField label="Distribución de declinación" id="decline-type" value={declineType}
          onChange={e => setDeclineType(e.target.value as typeof declineType)}>
          <option value="CONSTANT">Constante</option><option value="NORMAL">Normal</option><option value="UNIFORM">Uniforme</option>
        </SelectField>
        <TextField label={declineType === 'CONSTANT' ? 'Declinación anual (puntos porcentuales)' : declineType === 'NORMAL' ? 'Media anual (puntos porcentuales)' : 'Mínimo anual (puntos porcentuales)'} type="number" step="any" value={declineA} onChange={e => setDeclineA(e.target.value)} />
        {declineType !== 'CONSTANT' && <TextField label={declineType === 'NORMAL' ? 'Desviación estándar' : 'Máximo anual (puntos porcentuales)'} type="number" step="any" value={declineB} onChange={e => setDeclineB(e.target.value)} />}
        {!validDecline && <p role="status" className="text-xs text-danger-600">Completá los parámetros: constante entre 0 y 100; uniforme con mínimo menor al máximo entre 0 y 100; normal con desviación mayor a cero.</p>}
      </fieldset>}
      <Button variant="primary" loading={busy} disabled={!base.name.trim() || !validDecline} onClick={submit}>
        {mode === 'create' ? 'Crear nodo' : 'Guardar nodo'}
      </Button>
    </div>
  );
}
