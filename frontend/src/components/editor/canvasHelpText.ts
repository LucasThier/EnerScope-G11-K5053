/*
 * What the «?» help of the value-chain canvas says. It only explains what the
 * person can actually do: who cannot edit is never invited to add, move,
 * connect or delete anything.
 */

export interface HelpItem {
  term: string;
  text: string;
}

export interface HelpContext {
  mode: 'diagram' | 'map';
  canEdit: boolean;
  canEditConnections: boolean;
}

export const HELP_TITLE = { diagram: 'Cómo usar el diagrama', map: 'Cómo usar el mapa' } as const;

export function canvasHelpItems({ mode, canEdit, canEditConnections }: HelpContext): HelpItem[] {
  if (mode === 'map') {
    const items: HelpItem[] = [
      { term: 'Ver datos', text: 'Hacé clic en un marcador: sus datos se abren en el panel de la derecha.' },
    ];
    if (canEdit) {
      items.push(
        { term: 'Mover', text: 'Arrastrá el marcador hasta su nueva ubicación.' },
        { term: 'Ubicar', text: 'Con un nodo sin ubicación seleccionado, hacé clic en el mapa.' },
      );
    }
    items.push({ term: 'Navegar', text: 'Arrastrá el mapa para desplazarte y usá los controles de zoom.' });
    return items;
  }
  const items: HelpItem[] = [
    {
      term: 'Ver datos',
      text: 'Hacé clic en un nodo, o enfocalo con Tab y presioná Enter: sus datos se abren en el panel de la derecha. Escape quita la selección.',
    },
  ];
  if (canEdit) {
    items.push(
      { term: 'Agregar', text: 'Botón «Agregar nodo», abajo al centro: elegí el tipo y completá el formulario. También con doble clic en un espacio vacío del lienzo, que ubica el nodo en ese punto.' },
      { term: 'Mover', text: 'Seleccioná el nodo y arrastralo, o movelo con las flechas.' },
      { term: 'Eliminar', text: 'Seleccioná el nodo y presioná Suprimir; antes se pide confirmación.' },
    );
  }
  if (canEditConnections) {
    items.push(
      { term: 'Conectar', text: 'Arrastrá de un nodo a otro, o usá «Conectar con otro nodo…» en el panel.' },
      { term: 'Quitar conexión', text: 'Doble clic sobre la línea; antes se pide confirmación.' },
    );
  }
  items.push({ term: 'Navegar', text: 'Arrastrá el fondo para desplazarte y usá los controles de zoom.' });
  return items;
}

/** A line under the help for who may only look, so the missing actions are not a mystery. */
export function helpFootnote({ canEdit }: Pick<HelpContext, 'canEdit'>): string | null {
  return canEdit ? null : 'En esta versión tenés acceso de solo lectura.';
}

/** The message on an empty diagram: the main action only for who may edit. */
export function emptyDiagramMessage(canEdit: boolean): { title: string; hint: string | null } {
  return {
    title: 'Este diagrama todavía no tiene nodos.',
    hint: canEdit ? 'Agregá el primero con «Agregar nodo», abajo, o con doble clic en el lienzo.' : null,
  };
}
