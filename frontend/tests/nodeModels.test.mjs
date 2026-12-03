import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

/*
 * The small 3D model of each node type on the map's 3D view (nodeModels.ts): every type has one, they are valid
 * triangle meshes that fit their footprint, and they are different enough to tell the types apart at a glance —
 * above all the pipeline, which is a long, low pipe unlike every facility.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader();
const models = load(resolve(root, 'components/editor/nodeModels.ts'));
const { NODE_TYPE_SPECS } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const { MODEL_MAX_HEIGHT } = load(resolve(root, 'components/editor/mapModel.ts'));

const types = NODE_TYPE_SPECS.map((spec) => spec.type);

function extent(mesh) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], mesh.positions[i + k]);
      max[k] = Math.max(max[k], mesh.positions[i + k]);
    }
  }
  return { min, max, size: max.map((v, k) => v - min[k]) };
}

test('every node type of the catalogue has a model of its own', () => {
  assert.deepEqual([...models.MODELLED_TYPES].sort(), [...types].sort());
});

test('each model is a valid triangle mesh with unit normals and known colour slots', () => {
  for (const type of types) {
    const mesh = models.nodeModel(type);
    const vertices = mesh.tones.length;
    assert.ok(vertices > 0 && vertices % 3 === 0, `${type}: ${vertices} vertices`);
    assert.equal(mesh.positions.length, vertices * 3, type);
    assert.equal(mesh.normals.length, vertices * 3, type);
    for (let i = 0; i < mesh.positions.length; i++) assert.ok(Number.isFinite(mesh.positions[i]), type);
    for (let i = 0; i < mesh.normals.length; i += 3) {
      const length = Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]);
      assert.ok(Math.abs(length - 1) < 1e-3, `${type}: normal ${length}`);
    }
    for (const tone of mesh.tones) assert.ok(tone < models.MODEL_TONES.length, type);
    // Every model shows its group colour somewhere, so the stage reads in 3D as it does in the diagram.
    assert.ok(mesh.tones.includes(models.MODEL_TONES.indexOf('main')), `${type} uses its group colour`);
    // Small enough to rebuild every frame for hundreds of nodes.
    assert.ok(vertices < 6000, `${type}: ${vertices} vertices`);
  }
});

test('each model fits its 1×1 footprint, stands on the ground and is not taller than the tallest allowed', () => {
  for (const type of types) {
    const { min, max } = extent(models.nodeModel(type));
    assert.ok(min[0] >= -0.55 && max[0] <= 0.55, `${type}: x ${min[0]}..${max[0]}`);
    assert.ok(min[1] >= -0.55 && max[1] <= 0.55, `${type}: y ${min[1]}..${max[1]}`);
    assert.ok(Math.abs(min[2]) < 1e-6, `${type}: stands on the ground (${min[2]})`);
    assert.ok(max[2] <= MODEL_MAX_HEIGHT + 1e-6, `${type}: ${max[2]} high`);
  }
});

test('the pipeline is a long, low pipe and the well a tall derrick: the shapes tell them apart', () => {
  const pipe = extent(models.nodeModel('PIPELINE')).size;
  assert.ok(pipe[0] >= 0.95 && pipe[2] < 0.4, JSON.stringify(pipe));
  assert.ok(pipe[0] / pipe[2] > 2.5, 'wider than tall');
  const well = extent(models.nodeModel('WELL')).size;
  assert.ok(well[2] > 1, 'the derrick is the tallest model');
  for (const type of types.filter((t) => t !== 'WELL')) {
    assert.ok(extent(models.nodeModel(type)).size[2] < well[2], type);
  }
  // No two types share the same silhouette (bounding box and vertex count).
  const signatures = types.map((type) => {
    const mesh = models.nodeModel(type);
    return `${extent(mesh).size.map((v) => v.toFixed(2)).join('x')}/${mesh.tones.length}`;
  });
  assert.equal(new Set(signatures).size, types.length, signatures.join(' '));
});

test('models are built once per type and shared', () => {
  assert.equal(models.nodeModel('WELL'), models.nodeModel('WELL'));
  // An unknown type still gets a plain post instead of breaking the map.
  const unknown = models.nodeModel('NOT_A_TYPE');
  assert.ok(unknown.tones.length > 0);
});

test('the colour slots: main and dark follow the group colour, the rest are shared neutral materials', () => {
  assert.deepEqual(models.hexToRgb('#ff8000'), [1, 128 / 255, 0]);
  assert.deepEqual(models.hexToRgb('nonsense'), [128 / 255, 128 / 255, 128 / 255]);
  const blue = models.hexToRgb('#3b86b8');
  const tones = models.toneColors(blue);
  assert.equal(tones.length, models.MODEL_TONES.length);
  assert.deepEqual(tones[models.MODEL_TONES.indexOf('main')], blue);
  const dark = tones[models.MODEL_TONES.indexOf('dark')];
  for (let k = 0; k < 3; k++) assert.ok(dark[k] < blue[k] || blue[k] === 0);
  const red = models.toneColors(models.hexToRgb('#aa0000'));
  for (const tone of ['metal', 'steel', 'light', 'flame']) {
    const index = models.MODEL_TONES.indexOf(tone);
    assert.deepEqual(red[index], tones[index], tone);
  }
});
