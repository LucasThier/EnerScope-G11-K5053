import 'maplibre-gl/dist/maplibre-gl.css';
import { MapView } from '../components/editor/MapView';
import type { MapProjection } from '../components/editor/mapModel';
import { ThemeProvider } from '../hooks/ThemeProvider';
import { diagram } from './caseData';

interface Props {
  projection: MapProjection;
  selected: string;
  onSelect: (id: string) => void;
}

export default function CaseMap({ projection, selected, onSelect }: Props) {
  return (
    <ThemeProvider>
      <MapView diagram={diagram} projection={projection} selectedNodeId={selected}
        onSelectNode={(id) => { if (id) onSelect(id); }} onMoveGeo={() => {}} embedded />
    </ThemeProvider>
  );
}
