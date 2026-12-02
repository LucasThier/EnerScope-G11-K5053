import type { MetricUnit } from '../../types/comparison';
import { compactMetric, seriesColor, seriesShapePath, type NpvRange, type RangeScale } from '../../utils/comparison';

/**
 * One scenario's range on a scale shared by its box: the band from P10 to P90, a line at the median and the scenario's
 * shape at the mean, over a rail with the zero marked. A deterministic simulation (one round) has no band nor median, only
 * its shape. The picture is decorative for assistive technology: `label` says it in words, and the box's table holds
 * every figure.
 */
export function RangePlot({ range, scale, slot, label }: { range: NpvRange | null; scale: RangeScale; slot: number; label: string }) {
  const color = seriesColor(slot);
  const at = (value: number) => `${scale.position(value) * 100}%`;
  return <div role="img" aria-label={label} className="relative mx-2 h-6">
    <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-ink-200" />
    <span aria-hidden="true" className="absolute inset-y-0 w-px bg-ink-400" style={{ left: `${scale.zero * 100}%` }} />
    {range && range.low != null && range.high != null && <span aria-hidden="true"
      className={`absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full opacity-40 ${color.bg}`}
      style={{ left: at(range.low), width: `max(${(scale.position(range.high) - scale.position(range.low)) * 100}%, 2px)` }} />}
    {range && range.median != null && <span aria-hidden="true"
      className="absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-800" style={{ left: at(range.median) }} />}
    {range && <svg aria-hidden="true" width={14} height={14} viewBox="-1 -1 14 14"
      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible" style={{ left: at(range.mean) }}>
      <path d={seriesShapePath(slot)} className={`${color.fill} stroke-surface`} strokeWidth={1.5} paintOrder="stroke" />
    </svg>}
  </div>;
}

/**
 * The ends of a shared scale and its zero, in the indicator's unit, to sit right under the ranges (same `mx-2`). The
 * zero's label is left out near an end. Decorative: each range's label and the table say the figures.
 */
export function RangeAxis({ scale, unit, currency, className = '' }: { scale: RangeScale; unit: MetricUnit; currency?: string | null; className?: string }) {
  const showZero = scale.min < 0 && scale.max > 0 && scale.zero > 0.2 && scale.zero < 0.8;
  return <div aria-hidden="true" className={`relative mx-2 h-4 text-xs text-ink-500 tabular-nums ${className}`}>
    <span className="absolute left-0">{compactMetric(unit, scale.min, currency)}</span>
    {showZero && <span className="absolute -translate-x-1/2" style={{ left: `${scale.zero * 100}%` }}>0</span>}
    <span className="absolute right-0">{compactMetric(unit, scale.max, currency)}</span>
  </div>;
}

/** What each mark of a range means. The band and the median are named only when some scenario has them. */
export function RangeLegend({ band }: { band: boolean }) {
  return <ul aria-label="Referencias del gráfico" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
    {band && <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2.5 w-5 rounded-full bg-ink-500 opacity-40" />Banda: de P10 a P90 (8 de cada 10 rondas)</li>}
    {band && <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className="h-3.5 w-0.5 rounded-full bg-ink-800" />Línea: mediana</li>}
    <li className="flex items-center gap-1.5">
      <svg aria-hidden="true" width={12} height={12} viewBox="0 0 12 12" className="fill-ink-500"><path d={seriesShapePath(0)} /></svg>
      Forma del escenario: media</li>
    <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3.5 w-px bg-ink-400" />Cero</li>
  </ul>;
}
