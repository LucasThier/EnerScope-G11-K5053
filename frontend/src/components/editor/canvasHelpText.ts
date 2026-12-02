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
      { term: 'Ver datos', text: 'Hacé clic en un nodo: sus datos se abren en el panel de la derecha. Con Tab llegás a cada nodo y Enter lo selecciona.' },
      { term: 'Elementos', text: 'Círculo: instalación. Rombo: nodo de gasoducto. Línea gruesa: tramo de gasoducto. Línea punteada: otra conexión. Las flechas marcan el sentido del flujo; «Referencias», abajo a la derecha, explica cada uno.' },
      { term: '2D y 3D', text: 'Abajo al centro: 2D es el mapa plano; 3D muestra el globo inclinado con un modelo de cada instalación. En 3D, arrastrá con el botón derecho (o Ctrl) para girar e inclinar.' },
    ];
    if (canEdit) {
      items.push(
        { term: 'Agregar', text: 'Botón «Agregar nodo», abajo al centro: el nodo se ubica en el medio del mapa. También con doble clic en el mapa, que lo ubica en ese punto.' },
        { term: 'Mover', text: 'Arrastrá el nodo hasta su nueva ubicación.' },
        { term: 'Ubicar', text: 'Con un nodo sin ubicación seleccionado (están en «Referencias»), hacé clic en el mapa.' },
        { term: 'Editar', text: 'Doble clic en un nodo abre su formulario.' },
        { term: 'Eliminar', text: 'Seleccioná el nodo y presioná Suprimir; antes se pide confirmación.' },
      );
    }
    if (canEditConnections) {
      items.push(
        { term: 'Conectar', text: 'Usá «Conectar con otro nodo…» en el panel y hacé clic en el nodo de destino.' },
        { term: 'Quitar conexión', text: 'Hacé clic en la línea y elegí «Quitar conexión», o doble clic sobre ella; antes se pide confirmación.' },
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
