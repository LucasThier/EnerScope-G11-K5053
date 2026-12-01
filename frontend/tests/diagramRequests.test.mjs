/*
 * How many requests each action of the value chain editor makes, with a mocked API: `useDiagram` and
 * `useSelectedNodeDetail` wired as EditorPage wires them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';
import { createHookRuntime } from './hookRuntime.mjs';

const path = (name) => fileURLToPath(new URL(`../src/${name}`, import.meta.url));

async function editor({ selected = null, cloneOnEdit = false, fail = () => false } = {}) {
  const runtime = createHookRuntime();
  const log = [];
  const loading = [];
  let nodes = Array.from({ length: 6 }, (_, i) => ({
    id: `n${i}`, identity: `i${i}`, name: `N${i}`, state: 'RUNNING', type: { nodeType: 'PIPELINE' }, graphData: null,
  }));
  const answer = (name, data, effect) => {
    log.push(name);
    if (fail(name)) return Promise.reject(new Error(name));
    effect?.();
    return Promise.resolve({ data: { data: data?.() } });
  };
  const patch = (id, changes) => { nodes = nodes.map((n) => (n.id === id ? { ...n, ...changes } : n)); };
  const diagramApi = {
    get: () => answer('GET diagram', () => ({ versionId: 'v', nodes: structuredClone(nodes), connections: [] })),
    getNodeDetail: (_v, id) => answer(`GET node/${id}`, () => ({ id })),
    updateBasics: (_v, id, basics) => answer(`PATCH node/${id}/basics`, undefined, () => patch(id, basics)),
    editNode: (_v, id) => answer(`PATCH node/${id}`, undefined, () => { if (cloneOnEdit) patch(id, { id: `${id}-clone` }); }),
    updatePosition: (_v, id) => answer(`PATCH node/${id}/position`),
    addConnection: () => answer('POST connection'),
    deleteConnection: (_v, id) => answer(`DELETE connection/${id}`),
  };
  const load = createLoader((name) => {
    if (name === 'react') return runtime.react;
    if (name === '../api/diagram') return { diagramApi };
    if (name === '../api/errors') return { getErrorMessage: (_error, fallback) => fallback };
    if (name.endsWith('nodeCatalog')) return { buildNodePayload: () => ({}), buildCreatePayload: () => ({}) };
    return undefined;
  });
  const { useDiagram } = load(path('hooks/useDiagram.ts'));
  const { useSelectedNodeDetail } = load(path('hooks/useSelectedNodeDetail.ts'));
  await runtime.mount(() => {
    const diagram = useDiagram('v');
    const [selectedNodeId, setSelectedNodeId] = runtime.react.useState(selected);
    const detail = useSelectedNodeDetail(
      diagram.diagram, selectedNodeId, setSelectedNodeId, diagram.detailRevision, diagram.getNodeDetail,
    );
    loading.push(diagram.loading);
    return { ...diagram, ...detail, selectedNodeId, setSelectedNodeId };
  });
  log.length = 0;
  loading.length = 0;
  return {
    log,
    loading,
    get state() { return runtime.result; },
    async act(action) {
      await action(runtime.result);
      await runtime.settle();
    },
  };
}

const editData = (state) => state.editNodeData('n1', {}, {}, {}, {}, 'i1');

test('editing the data of an own node is the PATCH, one diagram and one read of the node, which changed', async () => {
  const page = await editor({ selected: 'n1' });
  await page.act(editData);
  assert.deepEqual(page.log, ['PATCH node/n1', 'GET diagram', 'GET node/n1']);
});

test('editing an inherited node reads only the new row, once, and moves the selection to it', async () => {
  const page = await editor({ selected: 'n1', cloneOnEdit: true });
  await page.act(editData);
  assert.deepEqual(page.log, ['PATCH node/n1', 'GET diagram', 'GET node/n1-clone']);
  assert.equal(page.state.selectedNodeId, 'n1-clone');
  assert.equal(page.state.selectedDetail.id, 'n1-clone');
});

test('a write reloads without turning the loading flag on', async () => {
  const page = await editor({ selected: 'n1' });
  await page.act(editData);
  await page.act((state) => state.removeElements(['n2'], []));
  assert.ok(page.loading.length > 0);
  assert.ok(page.loading.every((value) => value === false));
});

test('a reload asked for by itself still shows as loading', async () => {
  const page = await editor();
  await page.act((state) => state.reload());
  assert.deepEqual(page.loading.filter((value, i, all) => value !== all[i - 1]), [true, false]);
});

test('a silent reload that overtakes a loud one does not leave the loading flag on', async () => {
  const page = await editor();
  await page.act((state) => Promise.all([state.reload(), state.reload({ silent: true })]));
  assert.equal(page.state.loading, false);
});

test('deleting five nodes is five writes and one diagram', async () => {
  const page = await editor();
  await page.act((state) => state.removeElements(['n1', 'n2', 'n3', 'n4', 'n5'], []));
  assert.deepEqual(page.log, [...[1, 2, 3, 4, 5].map((i) => `PATCH node/n${i}/basics`), 'GET diagram']);
  assert.deepEqual(page.state.diagram.nodes.map((n) => n.id), ['n0']);
});

test('deleting other nodes does not read the selected one again', async () => {
  const page = await editor({ selected: 'n0' });
  await page.act((state) => state.removeElements(['n1', 'n2'], []));
  assert.deepEqual(page.log, ['PATCH node/n1/basics', 'PATCH node/n2/basics', 'GET diagram']);
});

test('deleting nodes and loose connections together reloads once, after the last write', async () => {
  const page = await editor();
  await page.act((state) => state.removeElements(['n1'], ['c1', 'c2']));
  assert.deepEqual(page.log, ['PATCH node/n1/basics', 'DELETE connection/c1', 'DELETE connection/c2', 'GET diagram']);
});

test('a failed delete stops there, shows what was deleted and keeps the reason', async () => {
  const page = await editor({ fail: (name) => name === 'PATCH node/n2/basics' });
  await page.act((state) => assert.rejects(state.removeElements(['n1', 'n2', 'n3'], ['c1'])));
  assert.deepEqual(page.log, ['PATCH node/n1/basics', 'PATCH node/n2/basics', 'GET diagram']);
  assert.equal(page.state.error, 'No se pudo eliminar el nodo');
  assert.equal(page.state.busy, false);
  assert.ok(!page.state.diagram.nodes.some((n) => n.id === 'n1'));
});

test('a delete that fails on its first write does not reload', async () => {
  const page = await editor({ fail: (name) => name.startsWith('DELETE') });
  await page.act((state) => assert.rejects(state.removeElements([], ['c1'])));
  assert.deepEqual(page.log, ['DELETE connection/c1']);
  assert.equal(page.state.error, 'No se pudo eliminar la conexión');
});

test('deleting nothing asks for nothing', async () => {
  const page = await editor();
  await page.act((state) => state.removeElements([], []));
  assert.deepEqual(page.log, []);
});

test('connecting two nodes does not read the selected one again', async () => {
  const page = await editor({ selected: 'n0' });
  await page.act((state) => state.addConnection('n1', 'n2'));
  assert.deepEqual(page.log, ['POST connection', 'GET diagram']);
});

test('renaming or moving the selected node reads it again, so the form never sends old values', async () => {
  const page = await editor({ selected: 'n0' });
  await page.act((state) => state.updateNodeBasics('n0', { name: 'Otro' }));
  assert.deepEqual(page.log, ['PATCH node/n0/basics', 'GET diagram', 'GET node/n0']);
  page.log.length = 0;
  await page.act((state) => state.moveNodeGraph('n0', 10, 20));
  assert.deepEqual(page.log.toSorted(), ['GET node/n0', 'PATCH node/n0/position']);
});

test('selecting another node reads it once', async () => {
  const page = await editor({ selected: 'n0' });
  await page.act((state) => state.setSelectedNodeId('n3'));
  assert.deepEqual(page.log, ['GET node/n3']);
});

test('the page deletes the whole selection in one call', () => {
  const page = readFileSync(path('pages/EditorPage.tsx'), 'utf8');
  assert.match(page, /await removeElements\(deletion\.nodeIds, deletion\.connectionIds\);/);
  assert.doesNotMatch(page, /for \(const id of deletion\./);
  assert.match(page, /removeElementsRaw\(canEdit \? nodeIds : \[\], canEditConnections \? connectionIds : \[\]\)/);
});
