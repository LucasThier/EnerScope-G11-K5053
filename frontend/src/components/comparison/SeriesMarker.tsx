import { seriesColor, seriesShapePath } from '../../utils/comparison';

/**
 * The shape of the scenario in `slot`, in its colour: the second signal (besides colour) in the charts and their legends.
 * Decorative: the scenario's name always sits beside it.
 */
export function SeriesMarker({ slot, size = 12, className = '' }: { slot: number; size?: number; className?: string }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 12 12" className={`shrink-0 ${seriesColor(slot).fill} ${className}`}>
    <path d={seriesShapePath(slot)} />
  </svg>;
}
