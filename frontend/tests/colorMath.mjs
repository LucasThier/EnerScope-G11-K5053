/*
 * Colour maths for the palette tests: WCAG contrast, CIE76 ΔE (Euclidean distance in CIELAB, D65) and the
 * Machado et al. (2009) matrices (severity 1.0) that simulate deuteranopia and protanopia on linear sRGB.
 */
const channel = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const linear = (hex) => rgb(hex).map(channel);

export const luminance = (hex) => linear(hex).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour at `alpha` over `base` (hex), as hex. */
export function mix(hex, base, alpha) {
  const [c, b] = [rgb(hex), rgb(base)];
  return '#' + c.map((v, i) => Math.round(b[i] * (1 - alpha) + v * alpha).toString(16).padStart(2, '0')).join('');
}

const MACHADO = {
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};

function toLab(lin) {
  const [r, g, b] = lin.map((v) => Math.min(1, Math.max(0, v)));
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** ΔE (CIE76) between two hex colours, as seen by `vision`: 'normal', 'deuteranopia' or 'protanopia'. */
export function deltaE(a, b, vision = 'normal') {
  const lab = (hex) => {
    const lin = linear(hex);
    const seen = vision === 'normal' ? lin : MACHADO[vision].map((row) => row.reduce((s, m, i) => s + m * lin[i], 0));
    return toLab(seen);
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** The closest pair of a list of hex colours: `{ min, a, b }` (indexes into the list). */
export function closestPair(colours, vision = 'normal') {
  let best = { min: Infinity, a: -1, b: -1 };
  for (let i = 0; i < colours.length; i++) for (let j = i + 1; j < colours.length; j++) {
    const d = deltaE(colours[i], colours[j], vision);
    if (d < best.min) best = { min: d, a: i, b: j };
  }
  return best;
}
