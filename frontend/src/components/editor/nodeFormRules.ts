import type { DeclineDistribution } from '../../types/diagram';

/* The decline curve of the node form, kept pure so it can be tested without a browser. */

/** What the person has typed in the curve, and which of its inputs they have already left. */
export interface DeclineInput {
  type: DeclineDistribution['type'];
  a: string;
  b: string;
}

const filled = (text: string) => text.trim() !== '' && Number.isFinite(Number(text));
const percentage = (value: number) => value >= 0 && value <= 100;

/** The first parameter on its own: constant value, mean or minimum. */
export function declineFirstValid({ type, a }: DeclineInput): boolean {
  return filled(a) && (type === 'NORMAL' || percentage(Number(a)));
}

/**
 * Constant: between 0 and 100. Uniform: minimum below maximum, both between 0 and 100. Normal: any mean and a
 * standard deviation above zero.
 */
export function declineValid(input: DeclineInput): boolean {
  if (!declineFirstValid(input)) return false;
  if (input.type === 'CONSTANT') return true;
  if (!filled(input.b)) return false;
  const b = Number(input.b);
  return input.type === 'NORMAL' ? b > 0 : b > Number(input.a) && b <= 100;
}

/**
 * Whether to show the curve's error: never before the person touched it or tried to send the form. Leaving the first
 * input of a two-value curve only complains when that value is wrong on its own, not because the second one, which
 * they are moving to, is still empty.
 */
export function showDeclineError(
  input: DeclineInput,
  interaction: { touchedFirst: boolean; touchedSecond: boolean; attempted: boolean },
): boolean {
  if (declineValid(input)) return false;
  if (interaction.attempted || interaction.touchedSecond) return true;
  return interaction.touchedFirst && (input.type === 'CONSTANT' || !declineFirstValid(input));
}
