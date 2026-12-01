/*
 * The one `<summary>`: the browser's own ▸ marker, semibold, 40px tall and 44px under 768px. No `flex` here: it would
 * take the marker away.
 */
import { focusRing } from './focusClasses';

export const disclosureClasses =
  'min-h-control-compact max-md:min-h-11 cursor-pointer rounded-control py-2.5 max-md:py-3 text-sm font-semibold ' +
  `leading-5 text-ink-800 ${focusRing}`;
