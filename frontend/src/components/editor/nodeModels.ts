/*
 * The small 3D model of each node type, drawn on the map's 3D view (the globe). Each model is a handful of low-poly
 * primitives (boxes, cylinders, cones, spheres) that evoke the real asset — a derrick for a well, a pipe on supports
 * for a pipeline, a carrier with spherical tanks — so the types are told apart at a glance, like the diagram's icons.
 *
 * Units: the footprint fits in a 1×1 square centred on the node's position (x east, y north) and z goes up from the
 * ground. `NodeModelsLayer` scales them to a fixed size on screen. Plain data, unit-tested in nodeModels.test.mjs.
 */
import type { NodeType } from '../../types/diagram';

/**
 * The colour slots of a model. `main` and `dark` follow the node's group colour (the same colour as its icon in the
 * diagram), the others are neutral materials shared by every model.
 */
export type ModelTone = 'main' | 'dark' | 'metal' | 'steel' | 'light' | 'flame';
export const MODEL_TONES: readonly ModelTone[] = ['main', 'dark', 'metal', 'steel', 'light', 'flame'];

export interface ModelMesh {
  /** x, y, z of every vertex; every three vertices make a triangle. */
  positions: Float32Array;
  /** Unit normal of every vertex (flat on boxes and cones, smooth around cylinders and spheres). */
  normals: Float32Array;
  /** Index in {@link MODEL_TONES} of every vertex. */
  tones: Uint8Array;
}

type Vec3 = [number, number, number];

class MeshBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private tones: number[] = [];

  private vertex(p: Vec3, n: Vec3, tone: ModelTone) {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(...normalize(n));
    this.tones.push(MODEL_TONES.indexOf(tone));
  }

  /** One triangle, with a normal per vertex (`n` for all three when flat). */
  triangle(a: Vec3, b: Vec3, c: Vec3, tone: ModelTone, normals?: [Vec3, Vec3, Vec3]) {
    const flat = normals ?? (() => {
      const n = cross(sub(b, a), sub(c, a));
      return [n, n, n] as [Vec3, Vec3, Vec3];
    })();
    this.vertex(a, flat[0], tone);
    this.vertex(b, flat[1], tone);
    this.vertex(c, flat[2], tone);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, tone: ModelTone) {
    this.triangle(a, b, c, tone);
    this.triangle(a, c, d, tone);
  }

  /** An axis-aligned box standing on `z0`, centred on (cx, cy). */
  box(cx: number, cy: number, z0: number, sx: number, sy: number, sz: number, tone: ModelTone) {
    const [x0, x1, y0, y1, z1] = [cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, z0 + sz];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], tone); // top
    this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], tone); // bottom
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], tone); // south
    this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], tone); // north
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], tone); // east
    this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], tone); // west
  }

  /** A closed cylinder from `a` to `b` (any direction): tanks, columns, chimneys and pipes. */
  cylinder(a: Vec3, b: Vec3, radius: number, tone: ModelTone, segments = 12) {
    const axis = normalize(sub(b, a));
    const [u, v] = basis(axis);
    const ring = (i: number): Vec3 => {
      const t = (i / segments) * Math.PI * 2;
      return add(scale(u, Math.cos(t)), scale(v, Math.sin(t)));
    };
    for (let i = 0; i < segments; i++) {
      const [d0, d1] = [ring(i), ring(i + 1)];
      const [p0, p1] = [add(a, scale(d0, radius)), add(a, scale(d1, radius))];
      const [q0, q1] = [add(b, scale(d0, radius)), add(b, scale(d1, radius))];
      this.triangle(p0, p1, q1, tone, [d0, d1, d1]);
      this.triangle(p0, q1, q0, tone, [d0, d1, d0]);
      this.triangle(b, q0, q1, tone, [axis, axis, axis]);
      const down = scale(axis, -1);
      this.triangle(a, p1, p0, tone, [down, down, down]);
    }
  }

  /** A cone (or, with 4 segments, a pyramid) standing on `z0`. */
  cone(cx: number, cy: number, z0: number, radius: number, height: number, tone: ModelTone, segments = 12, turn = 0) {
    const apex: Vec3 = [cx, cy, z0 + height];
    const at = (i: number): Vec3 => {
      const t = (i / segments) * Math.PI * 2 + turn;
      return [cx + Math.cos(t) * radius, cy + Math.sin(t) * radius, z0];
    };
    for (let i = 0; i < segments; i++) {
      const [p0, p1] = [at(i), at(i + 1)];
      this.triangle(p0, p1, apex, tone);
      this.triangle([cx, cy, z0], p1, p0, tone, [[0, 0, -1], [0, 0, -1], [0, 0, -1]]);
    }
  }

  /** A sphere, squashed in height by `zScale` (a tank's dome is a half-height sphere sunk in its cylinder). */
  sphere(center: Vec3, radius: number, tone: ModelTone, zScale = 1, segments = 12, rings = 8) {
    const point = (ring: number, seg: number): { p: Vec3; n: Vec3 } => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segments) * Math.PI * 2;
      const n: Vec3 = [Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi)];
      const p: Vec3 = [center[0] + n[0] * radius, center[1] + n[1] * radius, center[2] + n[2] * radius * zScale];
      return { p, n: [n[0], n[1], n[2] / zScale] };
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segments; s++) {
        const a = point(r, s);
        const b = point(r + 1, s);
        const c = point(r + 1, s + 1);
        const d = point(r, s + 1);
        if (r > 0) this.triangle(a.p, b.p, d.p, tone, [a.n, b.n, d.n]);
        if (r < rings - 1) this.triangle(b.p, c.p, d.p, tone, [b.n, c.n, d.n]);
      }
    }
  }

  /** A triangular roof (a prism along y): sawtooth factory roofs. */
  prism(x0: number, x1: number, y0: number, y1: number, z0: number, height: number, tone: ModelTone) {
    const top = z0 + height;
    // The ridge sits over the east edge, so the steep face looks east like a sawtooth roof.
    this.quad([x0, y0, z0], [x1, y0, top], [x1, y1, top], [x0, y1, z0], tone);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, top], [x1, y0, top], tone);
    this.triangle([x0, y0, z0], [x1, y0, z0], [x1, y0, top], tone);
    this.triangle([x0, y1, z0], [x1, y1, top], [x1, y1, z0], tone);
  }

  build(): ModelMesh {
    return {
      positions: Float32Array.from(this.positions),
      normals: Float32Array.from(this.normals),
      tones: Uint8Array.from(this.tones),
    };
  }
}

/** A vertical cylinder standing on `z0`. */
function column(m: MeshBuilder, cx: number, cy: number, z0: number, radius: number, height: number, tone: ModelTone, segments = 12) {
  m.cylinder([cx, cy, z0], [cx, cy, z0 + height], radius, tone, segments);
}

/** A storage tank: a cylinder topped by a low dome. */
function tank(m: MeshBuilder, cx: number, cy: number, radius: number, height: number, tone: ModelTone) {
  column(m, cx, cy, 0, radius, height, tone, 16);
  m.sphere([cx, cy, height], radius, tone, 0.35, 16, 8);
}

/** A low-poly model per node type. Each one is built once per type and shared by every node of that type. */
const BUILDERS: Record<NodeType, (m: MeshBuilder) => void> = {
  // A derrick (a tall pyramid frame) on a pad, with the wellhead beside it.
  WELL: (m) => {
    m.box(0, 0, 0, 0.8, 0.8, 0.06, 'steel');
    m.cone(0, 0, 0.06, 0.32, 1.19, 'main', 4, Math.PI / 4);
    column(m, 0.3, -0.3, 0.06, 0.07, 0.22, 'metal', 8);
  },
  // A hub collecting the flow of three wells through short pipes.
  GATHERING_NETWORK: (m) => {
    column(m, 0.2, 0, 0, 0.16, 0.36, 'main', 14);
    m.sphere([0.2, 0, 0.36], 0.16, 'main', 0.5);
    for (const y of [0.32, 0, -0.32]) {
      column(m, -0.36, y, 0, 0.07, 0.2, 'dark', 8);
      m.cylinder([-0.36, y, 0.1], [0.12, y * 0.25, 0.14], 0.035, 'metal', 6);
    }
  },
  // A process building with two distillation columns.
  TREATMENT_PLANT: (m) => {
    m.box(-0.17, -0.05, 0, 0.52, 0.7, 0.3, 'main');
    column(m, 0.27, 0.22, 0, 0.1, 0.9, 'metal', 12);
    m.sphere([0.27, 0.22, 0.9], 0.1, 'metal', 0.6);
    column(m, 0.27, -0.2, 0, 0.12, 0.65, 'metal', 12);
    m.sphere([0.27, -0.2, 0.65], 0.12, 'metal', 0.6);
    m.cylinder([0.08, 0.22, 0.22], [0.2, 0.22, 0.22], 0.03, 'steel', 6);
  },
  // A run of pipe lying on two supports, with a flange at each end: wide and low, unlike every other model.
  PIPELINE: (m) => {
    m.box(-0.22, 0, 0, 0.08, 0.34, 0.1, 'steel');
    m.box(0.22, 0, 0, 0.08, 0.34, 0.1, 'steel');
    m.cylinder([-0.5, 0, 0.22], [0.5, 0, 0.22], 0.13, 'main', 14);
    m.cylinder([-0.44, 0, 0.22], [-0.37, 0, 0.22], 0.17, 'dark', 14);
    m.cylinder([0.37, 0, 0.22], [0.44, 0, 0.22], 0.17, 'dark', 14);
  },
  // A T-junction of two pipes with a valve and its handwheel on top.
  PIPELINE_CONECTION: (m) => {
    m.box(-0.3, 0, 0, 0.08, 0.24, 0.1, 'steel');
    m.box(0.3, 0, 0, 0.08, 0.24, 0.1, 'steel');
    m.box(0, -0.3, 0, 0.24, 0.08, 0.1, 'steel');
    m.cylinder([-0.48, 0, 0.18], [0.48, 0, 0.18], 0.1, 'main', 12);
    m.cylinder([0, 0, 0.18], [0, -0.48, 0.18], 0.1, 'main', 12);
    m.sphere([0, 0, 0.18], 0.17, 'dark');
    m.cylinder([0, 0, 0.3], [0, 0, 0.56], 0.03, 'steel', 6);
    m.cylinder([0, 0, 0.56], [0, 0, 0.6], 0.17, 'dark', 14);
  },
  // A compressor house with the compressor beside it and two exhaust stacks.
  COMPRESSING_PLANT: (m) => {
    m.box(-0.1, 0, 0, 0.56, 0.72, 0.34, 'main');
    m.cylinder([0.3, -0.26, 0.13], [0.3, 0.26, 0.13], 0.13, 'metal', 12);
    column(m, -0.3, 0.24, 0.34, 0.06, 0.55, 'steel', 8);
    column(m, -0.3, -0.24, 0.34, 0.06, 0.4, 'steel', 8);
  },
  // Two large LNG storage tanks and the process train with its tall columns.
  GROUND_LIQUEFACTION_PLANT: (m) => {
    tank(m, -0.24, 0.22, 0.22, 0.38, 'light');
    tank(m, -0.24, -0.25, 0.2, 0.34, 'light');
    m.box(0.25, 0, 0, 0.36, 0.86, 0.12, 'dark');
    column(m, 0.25, 0.2, 0.12, 0.08, 0.92, 'main', 10);
    column(m, 0.25, -0.18, 0.12, 0.07, 0.68, 'main', 10);
  },
  // A floating hull with process modules on deck and a flare tower.
  FLNG_UNIT: (m) => {
    m.box(-0.08, 0, 0, 0.84, 0.38, 0.16, 'dark');
    m.cone(0.34, 0, 0, 0.19, 0.16, 'dark', 4, Math.PI / 4);
    m.box(-0.18, 0, 0.16, 0.38, 0.28, 0.16, 'main');
    m.box(0.1, 0, 0.16, 0.16, 0.28, 0.26, 'main');
    column(m, -0.42, 0, 0.16, 0.06, 0.12, 'metal', 8);
    column(m, 0.28, 0, 0.16, 0.025, 0.68, 'steel', 6);
    m.sphere([0.28, 0, 0.88], 0.055, 'flame', 1.4, 8, 6);
  },
  // A pier into the water with loading arms at its head, a storage tank and the control building on land.
  SEAPORT_TERMINAL: (m) => {
    m.box(0.12, 0, 0, 0.76, 0.12, 0.08, 'steel');
    m.box(0.42, 0, 0, 0.14, 0.54, 0.1, 'steel');
    tank(m, -0.28, 0.2, 0.18, 0.3, 'light');
    m.box(-0.28, -0.24, 0, 0.32, 0.22, 0.2, 'main');
    for (const y of [0.15, -0.15]) {
      m.cylinder([0.42, y, 0.1], [0.42, y, 0.58], 0.03, 'main', 6);
      m.cylinder([0.42, y, 0.58], [0.3, y, 0.46], 0.025, 'main', 6);
    }
  },
  // A carrier: hull, bridge at the stern and four spherical (Moss) LNG tanks.
  LNG_CAMER: (m) => {
    m.box(-0.05, 0, 0, 0.86, 0.34, 0.14, 'main');
    m.cone(0.38, 0, 0, 0.17, 0.14, 'main', 4, Math.PI / 4);
    m.box(-0.38, 0, 0.14, 0.12, 0.3, 0.22, 'light');
    for (const x of [-0.18, 0.04, 0.26]) m.sphere([x, 0, 0.24], 0.12, 'light');
  },
  // Three houses with pitched roofs: the gas reaches homes.
  INTERNAL_CONSUMPTION: (m) => {
    for (const [x, y] of [[-0.22, 0.2], [0.2, 0.22], [0, -0.2]] as const) {
      m.box(x, y, 0, 0.28, 0.28, 0.2, 'light');
      m.cone(x, y, 0.2, 0.22, 0.18, 'main', 4, Math.PI / 4);
    }
  },
  // A factory hall with a sawtooth roof and two chimneys.
  INDUSTRIAL_CONSUMPTION: (m) => {
    m.box(0, -0.08, 0, 0.84, 0.56, 0.24, 'light');
    for (const x0 of [-0.42, -0.14, 0.14]) m.prism(x0, x0 + 0.28, -0.36, 0.2, 0.24, 0.14, 'main');
    column(m, 0.26, 0.32, 0, 0.06, 0.88, 'main', 8);
    column(m, 0.04, 0.32, 0, 0.05, 0.7, 'main', 8);
  },
};

const cache = new Map<NodeType, ModelMesh>();

/** The model of a node type (built on first use, then shared). An unknown type gets a plain marker post. */
export function nodeModel(type: NodeType): ModelMesh {
  const cached = cache.get(type);
  if (cached) return cached;
  const builder = new MeshBuilder();
  const build = BUILDERS[type] ?? ((m: MeshBuilder) => {
    column(m, 0, 0, 0, 0.18, 0.5, 'main', 12);
    m.sphere([0, 0, 0.5], 0.18, 'main');
  });
  build(builder);
  const mesh = builder.build();
  cache.set(type, mesh);
  return mesh;
}

/** The node types that have a model of their own. */
export const MODELLED_TYPES = Object.keys(BUILDERS) as NodeType[];

export type Rgb = [number, number, number];

/** `#rrggbb` to 0..1 channels. */
export function hexToRgb(hex: string): Rgb {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? '808080';
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as Rgb;
}

const NEUTRAL_TONES: Record<Exclude<ModelTone, 'main' | 'dark'>, Rgb> = {
  metal: hexToRgb('#c3cad1'),
  steel: hexToRgb('#5d6773'),
  light: hexToRgb('#eef1f4'),
  flame: hexToRgb('#f59e0b'),
};

/** The colour of each tone for a node painted in `main` (its group colour). */
export function toneColors(main: Rgb): Rgb[] {
  return MODEL_TONES.map((tone) => {
    if (tone === 'main') return main;
    if (tone === 'dark') return main.map((c) => c * 0.62) as Rgb;
    return NEUTRAL_TONES[tone];
  });
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(a: Vec3): Vec3 {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}
/** Two unit vectors perpendicular to `axis` and to each other. */
function basis(axis: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = normalize(cross(axis, helper));
  return [u, normalize(cross(axis, u))];
}
