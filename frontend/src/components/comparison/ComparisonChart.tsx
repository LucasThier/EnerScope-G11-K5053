import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ComparisonResult } from '../../types/comparison';
import { SeriesMarker } from './SeriesMarker';
import {
  SERIES_FIELDS,
  SIMULATOR_UNIT_HELP,
  chartScale,
  compactMetric,
  formatMetric,
  hasAnnualData,
  lineSegments,
  placeEndLabels,
  seriesColor,
  seriesShapePath,
  wrapName,
  type SeriesField,
} from '../../utils/comparison';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { blockHeading } from '../ui/headingClasses';
import { segmentClasses, segmentGroupClasses } from '../ui/segmentClasses';
import { disclosureClasses } from '../ui/disclosureClasses';
import { focusRing } from '../ui/focusClasses';
import { tableBodyCellCompact, tableHeaderCellCompact } from '../ui/tableClasses';

const HEIGHT = 300;
const LEFT = 64;
const RIGHT = 20;
const TOP = 16;
const BOTTOM = 34;
/** The names at the end of the lines: 12px text (text-xs) on 16px lines, at most 20 characters a line. */
const LABEL_LINE = 16;
const LABEL_CHARS = 20;
const LABEL_COLUMN = 156;
/** Under this width (the chart's own, in px) there is no room for the names at the end: the legend says who is who. */
const LABELS_FROM = 560;

/**
 * «Evolución año por año»: one series at a time, chosen with tabs (recupero de la inversión, flujo de caja anual, volumen
 * producido y exportado). One 2px line per scenario with its shape every few years and its name at the end, a zero
 * baseline, a crosshair with every scenario's value on hover or arrow keys, and the exact values in a table underneath.
 * Missing years break the line. The chart is drawn at its real width, so its 12px text is 12px on every screen.
 */
export function ComparisonChart({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const slotOf = (index: number) => slots[index] ?? index;
  const [field, setField] = useState<SeriesField>('cumulativeCashFlow');
  const [year, setYear] = useState<number | null>(null);
  const [width, setWidth] = useState(760);
  // A callback ref: the frame comes and goes with the data of the chosen series, and the observer follows it.
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const definition = SERIES_FIELDS.find(f => f.field === field)!;
  const currency = result.scenarios[0]?.currency;
  const scale = chartScale(result.annual.map(s => s.points), field);
  const any = hasAnnualData(result.annual);

  useEffect(() => {
    if (!frame) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frame]);

  const valueAt = (seriesIndex: number, at: number) => result.annual[seriesIndex].points.find(p => p.year === at)?.[field] ?? null;
  // The last value of each line: where its name goes.
  const ends = result.annual.map((series, index) => {
    const last = [...series.points].sort((a, b) => b.year - a.year).find(p => p[field] != null);
    return last ? { id: series.evaluationId, index, value: last[field]!, lines: wrapName(names[series.evaluationId] ?? '', LABEL_CHARS) } : null;
  }).filter(end => end != null);
  const labelled = width >= LABELS_FROM && ends.length > 0;
  const right = labelled ? LABEL_COLUMN : RIGHT;
  // Eight names of two lines each do not fit in 300px: the chart grows to hold them rather than overlap them.
  const labelsHeight = ends.reduce((sum, end) => sum + end.lines.length * LABEL_LINE + 2, 0);
  const height = labelled ? Math.max(HEIGHT, labelsHeight + TOP + BOTTOM) : HEIGHT;

  const x = (value: number) => !scale || scale.maxYear === scale.minYear
    ? LEFT + (width - LEFT - right) / 2
    : LEFT + (value - scale.minYear) / (scale.maxYear - scale.minYear) * (width - LEFT - right);
  const y = (value: number) => !scale ? 0 : TOP + (scale.max - value) / (scale.max - scale.min) * (height - TOP - BOTTOM);
  const years = scale ? Array.from({ length: scale.maxYear - scale.minYear + 1 }, (_, i) => scale.minYear + i) : [];
  const labelEvery = Math.max(1, Math.ceil(years.length / Math.max(2, Math.floor((width - LEFT - right) / 56))));
  const labelTops = labelled && scale
    ? placeEndLabels(ends.map(end => ({ id: end.id, y: y(end.value), lines: end.lines.length })), 0, height - BOTTOM + LABEL_LINE, LABEL_LINE)
    : {};

  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    if (!scale || !svg.current) return;
    const box = svg.current.getBoundingClientRect();
    const ratio = ((event.clientX - box.left) / box.width * width - LEFT) / (width - LEFT - right);
    const nearest = Math.round(scale.minYear + ratio * (scale.maxYear - scale.minYear));
    setYear(Math.min(scale.maxYear, Math.max(scale.minYear, nearest)));
  }

  function keyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (!scale) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      setYear(current => Math.min(scale.maxYear, Math.max(scale.minYear, (current ?? (step > 0 ? scale.minYear - 1 : scale.maxYear + 1)) + step)));
    } else if (event.key === 'Escape') setYear(null);
  }

  const tooltipLeft = year == null ? 0 : x(year) / width * 100;
  const volume = definition.unit === 'SIMULATOR_UNIT';

  return <section aria-labelledby="year-evolution">
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="year-evolution" className={blockHeading}>Evolución año por año</h2>
          {any && <p className="relative mt-1 flex items-start gap-1 text-sm text-ink-500">
            <span>{definition.description}</span>
            {volume && <InfoPopover title="Unidades del simulador">{SIMULATOR_UNIT_HELP}</InfoPopover>}
          </p>}
        </div>
        {any && <div role="group" aria-label="Serie del gráfico" className={`${segmentGroupClasses()} max-w-full flex-wrap`}>
          {SERIES_FIELDS.map(f => <button key={f.field} type="button" onClick={() => setField(f.field)} aria-pressed={field === f.field}
            className={segmentClasses(field === f.field)}>{f.tab}</button>)}
        </div>}
      </div>

      {!any ? <p className="text-sm text-ink-500">Las simulaciones no guardan datos año por año.</p>
        : !scale ? <p className="text-sm text-ink-500">Las simulaciones no guardan datos para esta serie.</p> : <>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-700" aria-label="Referencias">
          {result.annual.map((series, index) => <li key={series.evaluationId} className="flex items-center gap-2">
            <span aria-hidden="true" className="relative flex w-10 shrink-0 items-center">
              <svg width="40" height="12" viewBox="0 0 40 12" className="shrink-0">
                <line x1="1" x2="39" y1="6" y2="6" strokeWidth={2} strokeLinecap="round" strokeDasharray={seriesColor(slotOf(index)).dash}
                  className={seriesColor(slotOf(index)).stroke} />
              </svg>
              <SeriesMarker slot={slotOf(index)} size={10} className="absolute left-3.5 stroke-surface" />
            </span>
            {names[series.evaluationId]}
          </li>)}
        </ul>
        <div ref={setFrame} className="relative">
          <svg ref={svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
            className="block max-w-full touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            role="img" tabIndex={0} aria-label={`${definition.label} por año para cada escenario. Usá las flechas para recorrer los años; los valores exactos están en la tabla.`}
            onPointerMove={pointerMove} onPointerLeave={() => setYear(null)} onKeyDown={keyDown} onBlur={() => setYear(null)}>
            {scale.ticks.map(tick => <g key={tick}>
              <line x1={LEFT} x2={width - right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'stroke-ink-400' : 'stroke-ink-100'}
                strokeWidth={tick === 0 ? 1.5 : 1} />
              <text x={LEFT - 10} y={y(tick) + 4} textAnchor="end" className="fill-ink-500 text-xs">
                {compactMetric(definition.unit, tick, null)}</text>
            </g>)}
            {years.map((at, i) => i % labelEvery === 0 &&
              <text key={at} x={x(at)} y={height - 10} textAnchor="middle" className="fill-ink-500 text-xs">{at}</text>)}
            {year != null && <line x1={x(year)} x2={x(year)} y1={TOP} y2={height - BOTTOM} className="stroke-ink-300" strokeWidth={1} />}
            {result.annual.map((series, index) => {
              const color = seriesColor(slotOf(index));
              return <g key={series.evaluationId}>
                {lineSegments(series.points, field).map((segment, s) => segment.length === 1
                  ? <circle key={s} cx={x(segment[0].year)} cy={y(segment[0].value)} r={4} className={color.fill} />
                  : <polyline key={s} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className={color.stroke}
                      strokeDasharray={color.dash} points={segment.map(p => `${x(p.year)},${y(p.value)}`).join(' ')} />)}
                {series.points.filter(p => p[field] != null && (p.year - (scale.minYear ?? 0) + index) % 4 === 0).map(p =>
                  <path key={p.year} d={seriesShapePath(slotOf(index))} transform={`translate(${x(p.year) - 6} ${y(p[field]!) - 6})`}
                    strokeWidth={1} className={`${color.fill} stroke-surface`} />)}
                {year != null && valueAt(index, year) != null &&
                  <circle cx={x(year)} cy={y(valueAt(index, year)!)} r={5} strokeWidth={2} className={`${color.fill} stroke-surface`} />}
              </g>;
            })}
            {/* The name of each scenario at the end of its line, moved apart when two would overlap; the legend above says the same. */}
            {labelled && <g aria-hidden="true">
              {ends.map(end => <text key={end.id} x={width - right + 12} y={labelTops[end.id] + LABEL_LINE - 4} className="fill-ink-700 text-xs">
                {end.lines.map((line, i) => <tspan key={i} x={width - right + 12} dy={i ? LABEL_LINE : 0}>{line}</tspan>)}
              </text>)}
            </g>}
          </svg>
          {year != null && <div role="status" className="pointer-events-none absolute top-2 z-10 w-60 rounded-control border border-ink-100 bg-raised px-3 py-2 text-sm shadow-float"
            style={{ left: `${tooltipLeft}%`, transform: tooltipLeft > 60 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}>
            <p className="mb-1 font-semibold text-ink-800">Año {year}</p>
            <ul className="flex flex-col gap-1">
              {result.annual.map((series, index) => <li key={series.evaluationId} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <SeriesMarker slot={slotOf(index)} size={10} />
                  <span className="truncate text-ink-600">{names[series.evaluationId]}</span>
                </span>
                <span className="shrink-0 font-medium text-ink-800 tabular-nums">{compactMetric(definition.unit, valueAt(index, year), currency)}</span>
              </li>)}
            </ul>
          </div>}
        </div>
        <details className="border-t border-ink-100 pt-1">
          <summary className={disclosureClasses}>Ver la tabla de valores</summary>
          {/* A narrow screen scrolls the table inside this region, which takes the focus so a keyboard can scroll it too. */}
          <div role="region" aria-label={`Tabla de valores: ${definition.label}`} tabIndex={0} className={`mt-2 overflow-x-auto rounded-control ${focusRing}`}>
            <table className="w-full text-left">
              <thead><tr className="border-b border-ink-200"><th scope="col" className={tableHeaderCellCompact}>Año</th>
                {result.annual.map(s => <th key={s.evaluationId} scope="col" className={tableHeaderCellCompact}>{names[s.evaluationId]}</th>)}</tr></thead>
              <tbody>{years.map(at => <tr key={at} className="border-b border-ink-100"><th scope="row" className={`${tableBodyCellCompact} font-medium text-ink-800`}>{at}</th>
                {result.annual.map((s, index) => <td key={s.evaluationId} className={`${tableBodyCellCompact} whitespace-nowrap tabular-nums`}>
                  {formatMetric(definition.unit, valueAt(index, at), currency)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </>}
    </Card>
  </section>;
}
