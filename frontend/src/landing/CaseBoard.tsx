import '@xyflow/react/dist/style.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Background, Controls, ReactFlow, useNodesState } from '@xyflow/react';
import { EnerNode } from '../components/editor/EnerNode';
import { flowAriaLabels } from '../components/editor/diagramInteraction';
import { ThemeProvider } from '../hooks/ThemeProvider';
import { useTheme } from '../hooks/useTheme';
import { boardColumns, boardEdges, boardNodes } from './caseLayout';

const nodeTypes = { ener: EnerNode };
const instructions = 'Usá las flechas para mover el nodo. Con Mayús lo movés más lejos.';
const labels = {
  ...flowAriaLabels(false, false),
  'node.a11yDescription.default': instructions,
  'node.a11yDescription.keyboardDisabled': instructions,
};
const fit = { padding: { top: '28px', right: '24px', bottom: '56px', left: '24px' }, maxZoom: 1.1 } as const;

interface Props {
  selected: string;
  onSelect: (id: string) => void;
}

function Canvas({ columns, selected, onSelect }: Props & { columns: number }) {
  const { resolved } = useTheme();
  const edges = useMemo(() => boardEdges(resolved), [resolved]);
  const initialNodes = useMemo(() => boardNodes(columns), [columns]);
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const visibleNodes = useMemo(() => nodes.map(node => ({ ...node, selected: node.id === selected })), [nodes, selected]);

  return (
    <div className="h-full bg-page font-sans text-ink-800 pointer-coarse:[&_.react-flow\_\_pane]:touch-pan-y! [&_.react-flow\_\_node]:touch-none!"
      onFocusCapture={event => {
        const id = event.target.closest<HTMLElement>('.react-flow__node')?.dataset.id;
        if (id) onSelect(id);
      }}>
      <ReactFlow
        aria-label="Flujo del gas" ariaLabelConfig={labels} colorMode={resolved}
        nodes={visibleNodes} edges={edges} nodeTypes={nodeTypes}
        onNodesChange={changes => onNodesChange(changes.filter(change => change.type !== 'select'))}
        onNodeMouseEnter={(_, node) => onSelect(node.id)}
        onNodeClick={(_, node) => onSelect(node.id)}
        onNodeDragStart={(_, node) => onSelect(node.id)}
        nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null}
        multiSelectionKeyCode={null} selectionKeyCode={null} panActivationKeyCode={null}
        panOnDrag={!window.matchMedia('(pointer: coarse)').matches} zoomOnScroll={false} preventScrolling={false} zoomOnDoubleClick={false}
        fitView fitViewOptions={fit} minZoom={0.25} maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={18} size={1.2} />
        <Controls showInteractive={false} fitViewOptions={fit} orientation="horizontal"
          className="overflow-hidden rounded-control border border-ink-100 shadow-raise! [&>button]:size-9! [&>button]:border-ink-100! [&>button]:bg-surface! [&>button]:text-ink-700! [&>button:hover]:bg-ink-50!" />
      </ReactFlow>
    </div>
  );
}

export default function CaseBoard(props: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(0);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setColumns(boardColumns(entry.contentRect.width));
    });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frame} className="border-y border-[#d8dfd4]">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#f5f8f2] px-4 py-2 text-sm text-[#405347] sm:px-6">
        <p>Arrastrá los nodos para moverlos. Pasá el cursor o tocá uno para ver su función.</p>
        <button type="button" className="min-h-9 rounded-full border border-[#bacdbb] px-4 font-bold text-[#0f4429] hover:bg-[#e1edd8]"
          onClick={() => setRevision(value => value + 1)}>Restablecer diagrama</button>
      </div>
      <div className={columns === 1 ? 'h-[592px]' : columns === 2 ? 'h-[464px]' : 'h-[364px]'}>
        <ThemeProvider>
          {columns > 0 && <Canvas key={columns + '-' + revision} columns={columns} {...props} />}
        </ThemeProvider>
      </div>
    </div>
  );
}
