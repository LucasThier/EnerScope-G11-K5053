import {
  useEffect, useId, useMemo, useRef, useState,
  type ChangeEvent, type FocusEvent, type FormEvent, type KeyboardEvent, type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { describeNodeSaveError } from '../../api/errors';
import { useTheme } from '../../hooks/useTheme';
import { Button } from '../ui/Button';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { ChevronDownIcon, CloseIcon } from '../ui/icons';
import { SelectField } from '../ui/SelectField';
import { TextField } from '../ui/TextField';
import { NodeIcon } from './nodeIcons';
import {
  OPERATION_NUMBER_FIELDS,
  STARTUP_LABEL,
  nodeFormErrors,
  operationsHaveData,
  operationsSummary,
  reviewSummary,
  visibleErrors,
  type FieldErrors,
  type OperationNumberKey,
  type OperationTexts,
} from './nodeFormRules';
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
  /** The «Escenarios» screen of the active project, linked from the note on economics. */
  scenariosPath?: string;
  /** A save that fails after the form was closed has nowhere here to say why. */
  onDetachedError?: (message: string) => void;
}

/** A titled block of the form; the title names the group for assistive technology too. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-2 border-t border-ink-100 pt-3">
      <h3 id={titleId} className={subHeading}>
        {title}
      </h3>
      {children}
    </div>
  );
}

/** A section that folds under its title; folded, one line says what it holds. Its fields stay mounted. */
function CollapsibleSection({
  title,
  summary,
  open,
  locked,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  /** It has an error to show, so it cannot be folded. */
  locked: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const summaryId = useId();
  const contentId = useId();
  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-2 border-t border-ink-100 pt-2">
      <h3 className={subHeading}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={contentId}
          aria-disabled={locked || undefined}
          aria-labelledby={titleId}
          aria-describedby={open ? undefined : summaryId}
          className="flex min-h-10 w-full items-center gap-2 rounded-control text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className="min-w-0 flex-1">
            <span id={titleId} className="block">
              {title}
            </span>
            {!open && (
              <span id={summaryId} className="block text-xs font-normal leading-4 text-ink-500">
                {summary}
              </span>
            )}
          </span>
          <ChevronDownIcon className={`h-4 w-4 shrink-0 text-ink-500 ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div id={contentId} hidden={!open}>
        {children}
      </div>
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
  scenariosPath,
  onDetachedError,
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
  // Opening the form moves the focus to its first editable field (the type is fixed on edit).
  useEffect(() => {
    panelRef.current
      ?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')
      ?.focus();
  }, []);

  const [declineType, setDeclineType] = useState<import('../../types/diagram').DeclineDistribution['type']>(initial?.base.declineCurve?.type ?? 'CONSTANT');
  const [declineA, setDeclineA] = useState(String(initial?.base.declineCurve?.val_a ?? initial?.typeFields.declineCurve ?? ''));
  const [declineB, setDeclineB] = useState(String(initial?.base.declineCurve?.val_b ?? ''));
  // A field's error waits until the person leaves it or tries to send the form.
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [attempted, setAttempted] = useState(false);
  // Fields where the browser holds text it cannot read as a number: their value reads "".
  const [badInput, setBadInput] = useState<Record<string, boolean>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverFieldErrors, setServerFieldErrors] = useState<FieldErrors>({});
  // Bumped to take the focus to the first field with an error, once it is shown (and its section unfolded).
  const [focusRequest, setFocusRequest] = useState(0);
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const submitRef = useRef<HTMLDivElement>(null);

  // Unsaved changes: anything that differs from the values the form opened with.
  const snapshot = JSON.stringify([type, base, numericBase, startupDay, typeFields, declineType, declineA, declineB,
    Object.keys(badInput).filter((key) => badInput[key])]);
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

  const typeParameters = spec ? operationalFields(spec).filter((f) => f.key !== 'declineCurve') : [];
  const errors = nodeFormErrors({
    name: base.name,
    typeFields: typeParameters.map((f) => ({
      key: f.key, text: typeFields[f.key] ?? '', badInput: badInput[`type.${f.key}`],
    })),
    decline: type === 'WELL'
      ? { type: declineType, a: declineA, b: declineB,
          badFirst: badInput['decline.first'], badSecond: badInput['decline.second'] }
      : null,
    operations: OPERATION_NUMBER_FIELDS.map(({ key }) => ({
      key, text: numericBase[key], badInput: badInput[`base.${key}`],
    })),
  });
  const shown = visibleErrors(errors, { touched, attempted }, serverFieldErrors);
  const clientErrorCount = Object.keys(errors).length;

  const operationDefaults = defaultBaseValues() as unknown as Record<OperationNumberKey, number>;
  // Unfolded from the start only when it already holds data. Not remembered between forms.
  const [operationsOpen, setOperationsOpen] = useState(
    () => mode === 'edit' && operationsHaveData(numericBase, startupDay, operationDefaults),
  );
  const operationsError = Object.keys(shown).some((key) => key.startsWith('base.'));
  // An error unfolds the section, and it stays unfolded once the error is fixed.
  if (operationsError && !operationsOpen) setOperationsOpen(true);

  useEffect(() => {
    if (focusRequest === 0) return;
    const field = panelRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus();
    // Brings the message under the input into view too.
    field?.parentElement?.parentElement?.scrollIntoView?.({ block: 'nearest' });
  }, [focusRequest]);

  // What every validated input shares. `onInput` also hears text that leaves the value as "" ("e", "-").
  function checked(key: string) {
    const track = (input: HTMLInputElement) => {
      const bad = Boolean(input.validity?.badInput);
      setBadInput((prev) => (Boolean(prev[key]) === bad ? prev : { ...prev, [key]: bad }));
    };
    return {
      error: shown[key],
      onInput: (e: FormEvent<HTMLInputElement>) => {
        track(e.currentTarget);
        forgetServerError(key);
      },
      onBlur: (e: FocusEvent<HTMLInputElement>) => {
        track(e.currentTarget);
        setTouched((prev) => ({ ...prev, [key]: true }));
      },
    };
  }

  // What the server said about a field no longer applies once it changes.
  function forgetServerError(key: string) {
    setServerFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  /** Drops what was known about inputs that are about to be replaced. */
  function forgetFields(matches: (key: string) => boolean) {
    const without = <T,>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => !matches(key)));
    setTouched(without);
    setBadInput(without);
    setServerFieldErrors(without);
  }

  const baseField = (key: OperationNumberKey) => ({
    label: OPERATION_NUMBER_FIELDS.find((f) => f.key === key)!.label,
    density: 'compact' as const,
    type: 'number',
    value: numericBase[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      setNumericBase((b: OperationTexts) => ({ ...b, [key]: value }));
    },
    ...checked(`base.${key}`),
  });

  function num(v: string): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || sending.current || !spec) return;
    if (clientErrorCount > 0) {
      setAttempted(true);
      setServerError(null);
      if (Object.keys(errors).some((key) => key.startsWith('base.'))) setOperationsOpen(true);
      setFocusRequest((request) => request + 1);
      return;
    }
    sending.current = true;
    setServerError(null);
    setServerFieldErrors({});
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
    } catch (error) {
      const failure = describeNodeSaveError(
        error,
        mode === 'create' ? 'No se pudo crear el nodo' : 'No se pudo guardar el nodo',
        typeParameters.map((f) => f.key),
      );
      if (!mounted.current) {
        onDetachedError?.(failure.message);
        return;
      }
      // The form stays open and as typed.
      setServerError(failure.message);
      setServerFieldErrors(failure.fieldErrors);
      if (Object.keys(failure.fieldErrors).length > 0) {
        if (Object.keys(failure.fieldErrors).some((key) => key.startsWith('base.'))) setOperationsOpen(true);
        setFocusRequest((request) => request + 1);
      } else {
        // A submit button disabled while saving drops the focus; give it back so the keyboard stays in the form.
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) {
            submitRef.current?.querySelector<HTMLElement>('button[type="submit"]')?.focus();
          }
        });
      }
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
          <h2 id={titleId} className={blockHeading}>
            {mode === 'create' ? 'Agregar nodo' : 'Editar nodo'}
          </h2>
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
            // What was typed is kept: only the fields of the chosen type are shown and sent. The new fields have
            // not been touched, so none of them complains yet.
            onChange={(e) => {
              setType(e.target.value as NodeType);
              setAttempted(false);
              setServerError(null);
              forgetFields((key) => key.startsWith('type.') || key.startsWith('decline.'));
            }}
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
          {...checked('name')}
          placeholder="p. ej., Pozo Norte 1"
        />

        <SelectField
          id="node-form-state"
          label="Estado"
          density="compact"
          value={base.state}
          error={shown.state}
          onChange={(e) => {
            forgetServerError('state');
            setBase((b) => ({ ...b, state: e.target.value as NodeState }));
          }}
        >
          {stateOptions.map((s) => (
            <option key={s} value={s}>
              {NODE_STATE_LABELS[s]}
            </option>
          ))}
        </SelectField>

        {spec && operationalFields(spec).length > 0 && (
          <Section title={`Parámetros de ${spec.label}`}>
            {/* Keyed by type so no input keeps text of the previous type that its value cannot hold. */}
            <div key={type} className={FIELD_GRID}>
              {typeParameters.map((f) => (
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
                    {...checked(`type.${f.key}`)}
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
                forgetFields((key) => key === 'decline.second');
              }}>
              <option value="CONSTANT">Constante</option><option value="NORMAL">Normal</option><option value="UNIFORM">Uniforme</option>
            </SelectField>
            <TextField label={declineType === 'CONSTANT' ? 'Declinación anual (puntos porcentuales)' : declineType === 'NORMAL' ? 'Media anual (puntos porcentuales)' : 'Mínimo anual (puntos porcentuales)'}
              density="compact" requiredMark type="number" step="any" value={declineA}
              onChange={e => setDeclineA(e.target.value)} {...checked('decline.first')} />
            {declineType !== 'CONSTANT' && <TextField key={declineType} label={declineType === 'NORMAL' ? 'Desviación estándar' : 'Máximo anual (puntos porcentuales)'}
              density="compact" requiredMark type="number" step="any" value={declineB}
              onChange={e => setDeclineB(e.target.value)} {...checked('decline.second')} />}
          </Section>
        )}

        <CollapsibleSection
          title="Operación y mantenimiento"
          summary={operationsSummary(numericBase, startupDay, operationDefaults)}
          open={operationsOpen}
          locked={operationsError}
          onToggle={() => {
            if (!operationsError) setOperationsOpen((open) => !open);
          }}
        >
          <div className={FIELD_GRID}>
            <TextField {...baseField('lifespanInMonths')} />
            <TextField {...baseField('wastePercentage')} step="any" />
            <div className="col-span-2">
              <TextField {...baseField('maintenanceIntervalInDays')} />
            </div>
            <div className="col-span-2">
              <TextField {...baseField('maintenanceDuration')} />
            </div>
            <div className="col-span-2">
              <TextField
                label={STARTUP_LABEL}
                density="compact"
                type="date"
                value={startupDay}
                error={shown['base.startupDate']}
                hint={mode === 'edit' ? 'Una fecha ya cargada se puede cambiar, pero no borrar desde acá.' : undefined}
                onChange={(e) => {
                  forgetServerError('base.startupDate');
                  setStartupDay(e.target.value);
                }}
              />
            </div>
          </div>
        </CollapsibleSection>

        <p className="text-xs leading-4 text-ink-500">
          La configuración económica se edita en{' '}
          {scenariosPath ? (
            <Link
              to={scenariosPath}
              className="rounded font-semibold text-brand-800 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Escenarios
            </Link>
          ) : (
            'Escenarios'
          )}
          .
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-ink-100 px-4 py-3">
        {serverError ? (
          <p role="alert" className="max-h-24 overflow-y-auto text-xs font-medium text-danger-600">
            {serverError}
          </p>
        ) : (
          <>
            {/* Always in the page, so a screen reader announces the summary when it appears. */}
            <p
              aria-live="polite"
              className={attempted && clientErrorCount > 0 ? 'text-xs font-medium text-danger-600' : 'sr-only'}
            >
              {attempted && clientErrorCount > 0 ? reviewSummary(clientErrorCount) : ''}
            </p>
            {!(attempted && clientErrorCount > 0) && <p className="text-xs text-ink-500">* Obligatorio</p>}
          </>
        )}
        <div ref={submitRef} className="flex justify-end gap-2">
          <Button variant="ghost" size="compact" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" size="compact" loading={busy}>
            {mode === 'create' ? 'Crear nodo' : 'Guardar nodo'}
          </Button>
        </div>
      </div>
    </form>
  );
}
