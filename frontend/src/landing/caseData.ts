import type { Diagram, DiagramNode, NodeType } from '../types/diagram';
import { specForType } from '../components/editor/nodeCatalog';

// Saved outputs of the same one-year exercise. Amounts are in USD, capacities in units/hour.
export const scenarios = [
  { label: 'Base', focus: 'PIPELINE', well: 120, pipeline: 80, investment: 0, volume: 700000, npv: 350909.09 },
  { label: 'Ampliar el pozo', focus: 'WELL', well: 160, pipeline: 80, investment: 50000, volume: 700000, npv: 303636.36 },
  { label: 'Ampliar el gasoducto', focus: 'PIPELINE', well: 120, pipeline: 120, investment: 50000, volume: 1050000, npv: 526363.64 },
] as const;

type Scenario = typeof scenarios[number];

function facility(nodeType: NodeType, name: string, longitude: number, latitude: number, description: string) {
  const { vertical, role } = specForType(nodeType)!;
  const node: DiagramNode = {
    id: nodeType, identity: nodeType, name, state: 'RUNNING',
    type: { nodeType, vertical, role },
    graphData: { graphPosition: null, geographicalPosition: { longitude, latitude } },
  };
  return { ...node, description };
}

// Illustrative locations, not actual asset coordinates. One node of each type in this example.
export const chain = [
  facility('WELL', 'Pozo Norte', -69.3, -37.6, 'Produce el gas que ingresa a la red colectora.'),
  facility('GATHERING_NETWORK', 'Red colectora', -68.35, -38.2, 'Reúne el gas del pozo y lo conduce a la planta de tratamiento.'),
  facility('TREATMENT_PLANT', 'Tratamiento', -67.4, -38.85, 'Acondiciona el gas antes de enviarlo al gasoducto.'),
  facility('PIPELINE', 'Gasoducto', -66.3, -39.35, 'Transporta el gas tratado hasta la unidad de licuefacción.'),
  facility('FLNG_UNIT', 'Unidad FLNG', -65.1, -40.94, 'Licúa el gas y almacena el GNL hasta la carga del buque.'),
  facility('LNG_CAMER', 'Buque metanero', -64.05, -41.32, 'Retira el GNL en cargas de 1.000 unidades. Solo se cuentan las cargas despachadas.'),
];

export const diagram: Diagram = {
  versionId: 'public-example',
  nodes: chain,
  connections: chain.slice(1).map((node, i) => ({
    id: 'link-' + i, identity: 'link-' + i, fromNodeId: chain[i].id, toNodeId: node.id,
  })),
};

export const quantity = (value: number) => value.toLocaleString('es-AR');
export const money = (value: number) => value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function outcome(scenario: Scenario) {
  const base = scenarios[0];
  if (scenario.pipeline > base.pipeline) return 'El gasoducto ya puede transportar toda la producción. Exportás ' +
    quantity(scenario.volume - base.volume) + ' unidades más y el VAN sube USD ' + money(scenario.npv - base.npv) + '.';
  if (scenario.well > base.well) return 'El gasoducto sigue al límite. Exportás lo mismo y el VAN baja USD ' +
    money(base.npv - scenario.npv) + ' por la inversión adicional.';
  return 'El gasoducto limita el caudal. Quedan ' + (scenario.well - scenario.pipeline) + ' unidades por hora de capacidad del pozo sin aprovechar.';
}
