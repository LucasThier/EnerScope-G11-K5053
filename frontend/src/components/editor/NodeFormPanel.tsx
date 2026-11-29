import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useTheme } from '../../hooks/useTheme';
import { Button } from '../ui/Button';
import { CloseIcon } from '../ui/icons';
import { SelectField } from '../ui/SelectField';
import { TextField } from '../ui/TextField';
import { NodeIcon } from './nodeIcons';
import { declineFirstValid, declineValid, showDeclineError } from './nodeFormRules';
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

/** A titled block of the form; the title names the group for assistive technology too. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-2 border-t border-ink-100 pt-3">
      <h4 id={titleId} className="text-sm font-semibold text-ink-800">
        {title}
      </h4>
      {children}
    </div>
  );
}

/** Two columns; every control is 40px and every label one line, so the inputs of a row stay level. */
const FIELD_GRID = 'grid grid-cols-2 items-start gap-x-2 gap-y-2.5';

/**
 * Create or edit a node. On edit the type is fixed (shown under the title); on create it is chosen. The header and
 * the actions stay put while the fields scroll. Enter in a field sends the form and Escape closes it.
 */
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
  const panelRef = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const declineId = useId();
  // Opening the form moves the focus to its first editable field (the type is fixed on edit).
  useEffect(() => {
    panelRef.current
      ?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')
      ?.focus();
  }, []);

  const [declineType, setDeclineType] = useState<import('../../types/diagram').DeclineDistribution['type']>(initial?.base.declineCurve?.type ?? 'CONSTANT');
  const [declineA, setDeclineA] = useState(String(initial?.base.declineCurve?.val_a ?? initial?.typeFields.declineCurve ?? ''));
  const [declineB, setDeclineB] = useState(String(initial?.base.declineCurve?.val_b ?? ''));
  const decline = { type: declineType, a: declineA, b: declineB };
  const validDecline = type !== 'WELL' || declineValid(decline);
  // The curve's error waits until the person leaves one of its inputs or tries to send the form.
  const [touchedDecline, setTouchedDecline] = useState({ first: false, second: false });
  const [attempted, setAttempted] = useState(false);
  const declineError = type === 'WELL'
    && showDeclineError(decline, { touchedFirst: touchedDecline.first, touchedSecond: touchedDecline.second, attempted });
  const declineErrorId = `${declineId}-error`;
  const sending = useRef(false);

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || sending.current || !spec || !base.name.trim()) return;
    if (!validDecline) {
      setAttempted(true);
      const invalid = declineFirstValid(decline) ? 'second' : 'first';
      panelRef.current?.querySelector<HTMLElement>(`[data-decline="${invalid}"]`)?.focus();
      return;
    }
    sending.current = true;
    try {
      await onSubmit(spec, { ...base,
        ...(type === 'WELL' ? { declineCurve: { type: declineType, val_a: Number(declineA), val_b: declineType === 'CONSTANT' ? null : Number(declineB) } } : {}),
        lifespanInMonths: num(numericBase.lifespanInMonths),
        maintenanceIntervalInDays: num(numericBase.maintenanceIntervalInDays),
        maintenanceDuration: num(numericBase.maintenanceDuration),
        wastePercentage: num(numericBase.wastePercentage),
        startupDate: startupDay && startupDay !== initial?.base.startupDate?.slice(0, 10)
          ? startupDay + 'T00:00:00Z'
          : initial?.base.startupDate ?? null,
      }, Object.fromEntries(Object.entries(typeFields).map(([key,value]) => [key,num(value)])));
    } catch {
      // The page already shows why it failed (useDiagram keeps the message); the form stays as typed.
      return;
    } finally {
      sending.current = false;
    }
    // Saved: nothing is left to lose, so closing must not ask.
    onDirtyChange?.(false);
    onClose();
  }

  // Escape closes the form, asking first if something would be lost. It stops here, so neither the canvas nor
  // the question that may open reacts to the same key press.
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (!busy) onClose();
  }

  return (
    <form
      ref={panelRef}
      noValidate
      onSubmit={submit}
      onKeyDown={handleKeyDown}
      aria-labelledby={titleId}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col focus:outline-none"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-ink-100 py-2 pl-4 pr-2">
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-on-accent"
          style={{ background: color }}
        >
          <NodeIcon type={type} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="text-sm font-semibold text-ink-700">
            {mode === 'create' ? 'Agregar nodo' : 'Editar nodo'}
          </h3>
          {mode === 'edit' && <p className="text-xs text-ink-500">{spec?.label}</p>}
        </div>
        <Button
          variant="ghost"
          size="compact"
          className="w-10 shrink-0 px-0!"
          onClick={onClose}
          aria-label="Cerrar"
          title="Cerrar"
        >
          <CloseIcon className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 scroll-py-3 flex-col gap-3 overflow-y-auto px-4 py-3">
        {mode === 'create' && (
          <SelectField
            id="node-form-type"
            label="Tipo"
            density="compact"
            value={type}
            // What was typed is kept: only the fields of the chosen type are shown and sent.
            onChange={(e) => setType(e.target.value as NodeType)}
          >
            {NODE_TYPE_SPECS.map((s) => (
              <option key={s.type} value={s.type}>
                {s.label}
              </option>
            ))}
          </SelectField>
        )}

        <TextField
          label="Nombre"
          density="compact"
          requiredMark
          value={base.name}
          onChange={(e) => setBase((b) => ({ ...b, name: e.target.value }))}
          placeholder="p. ej., Pozo Norte 1"
        />

        <SelectField
          id="node-form-state"
          label="Estado"
          density="compact"
          value={base.state}
          onChange={(e) => setBase((b) => ({ ...b, state: e.target.value as NodeState }))}
        >
          {stateOptions.map((s) => (
            <option key={s} value={s}>
              {NODE_STATE_LABELS[s]}
            </option>
          ))}
        </SelectField>

        {spec && operationalFields(spec).length > 0 && (
          <Section title={`Parámetros de ${spec.label}`}>
            <div className={FIELD_GRID}>
              {operationalFields(spec).filter(f => f.key !== 'declineCurve').map((f) => (
                <div key={f.key} className={f.wide ? 'col-span-2' : undefined}>
                  <TextField
                    label={f.label}
                    density="compact"
                    type="number"
                    step="any"
                    value={typeFields[f.key] ?? ''}
                    onChange={(e) =>
                      setTypeFields((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>
          </Section>
        )}

        {type === 'WELL' && (
          <Section title="Curva de declinación">
            <SelectField label="Distribución de declinación" id="decline-type" density="compact" value={declineType}
              onChange={e => {
                setDeclineType(e.target.value as typeof declineType);
                setTouchedDecline((t) => ({ ...t, second: false }));
              }}>
              <option value="CONSTANT">Constante</option><option value="NORMAL">Normal</option><option value="UNIFORM">Uniforme</option>
            </SelectField>
            <TextField label={declineType === 'CONSTANT' ? 'Declinación anual (puntos porcentuales)' : declineType === 'NORMAL' ? 'Media anual (puntos porcentuales)' : 'Mínimo anual (puntos porcentuales)'}
              density="compact" requiredMark type="number" step="any" data-decline="first" value={declineA}
              {...(declineError ? { 'aria-describedby': declineErrorId } : {})}
              onBlur={() => setTouchedDecline((t) => ({ ...t, first: true }))}
              onChange={e => setDeclineA(e.target.value)} />
            {declineType !== 'CONSTANT' && <TextField label={declineType === 'NORMAL' ? 'Desviación estándar' : 'Máximo anual (puntos porcentuales)'}
              density="compact" requiredMark type="number" step="any" data-decline="second" value={declineB}
              {...(declineError ? { 'aria-describedby': declineErrorId } : {})}
              onBlur={() => setTouchedDecline((t) => ({ ...t, second: true }))}
              onChange={e => setDeclineB(e.target.value)} />}
            {declineError && <p id={declineErrorId} role="status" className="text-xs text-danger-600">Completá los parámetros: constante entre 0 y 100; uniforme con mínimo menor al máximo entre 0 y 100; normal con desviación mayor a cero.</p>}
          </Section>
        )}

        <Section title="Operación y mantenimiento">
          <div className={FIELD_GRID}>
            <TextField
              label="Vida útil (meses)"
              density="compact"
              type="number"
              value={numericBase.lifespanInMonths}
              onChange={(e) => setNumericBase((b) => ({ ...b, lifespanInMonths: e.target.value }))}
            />
            <TextField
              label="Pérdidas (%)"
              density="compact"
              type="number"
              step="any"
              value={numericBase.wastePercentage}
              onChange={(e) => setNumericBase((b) => ({ ...b, wastePercentage: e.target.value }))}
            />
            <div className="col-span-2">
              <TextField
                label="Intervalo de mantenimiento (días)"
                density="compact"
                type="number"
                value={numericBase.maintenanceIntervalInDays}
                onChange={(e) => setNumericBase((b) => ({ ...b, maintenanceIntervalInDays: e.target.value }))}
              />
            </div>
            <div className="col-span-2">
              <TextField
                label="Duración del mantenimiento (horas)"
                density="compact"
                type="number"
                value={numericBase.maintenanceDuration}
                onChange={(e) => setNumericBase((b) => ({ ...b, maintenanceDuration: e.target.value }))}
              />
            </div>
            <div className="col-span-2">
              <TextField
                label="Puesta en marcha"
                density="compact"
                type="date"
                value={startupDay}
                hint={mode === 'edit' ? 'Una fecha ya cargada se puede cambiar, pero no borrar desde acá.' : undefined}
                onChange={(e) => setStartupDay(e.target.value)}
              />
            </div>
          </div>
        </Section>

        <p className="text-xs leading-4 text-ink-500">La configuración económica se edita en Escenarios.</p>
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-ink-100 px-4 py-3">
        <p className="text-xs text-ink-500">* Obligatorio</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="compact" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" size="compact" loading={busy} disabled={!base.name.trim()}>
            {mode === 'create' ? 'Crear nodo' : 'Guardar nodo'}
          </Button>
        </div>
      </div>
    </form>
  );
}
