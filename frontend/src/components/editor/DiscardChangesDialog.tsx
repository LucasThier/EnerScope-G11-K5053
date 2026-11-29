import { Button } from '../ui/Button';
import { Modal, ModalFooter } from '../ui/Modal';

/**
 * Asked before the node panel loses edits nobody saved: picking another node,
 * clearing the selection, closing the panel, opening another form, going to
 * another screen, changing project or closing the session. Another screen with
 * something to lose passes its own `description`.
 */
export function DiscardChangesDialog({
  open,
  onKeepEditing,
  onDiscard,
  description = 'Los cambios del panel del nodo todavía no se guardaron. Si seguís, se pierden.',
}: {
  open: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
  description?: string;
}) {
  return (
    <Modal open={open} onClose={onKeepEditing} title="Hay cambios sin guardar">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-700">{description}</p>
        {/* «Seguir editando» goes first: the modal focuses the first control of its body. */}
        <ModalFooter>
          <Button variant="ghost" onClick={onKeepEditing}>
            Seguir editando
          </Button>
          <Button variant="danger" onClick={onDiscard}>
            Descartar cambios
          </Button>
        </ModalFooter>
      </div>
    </Modal>
  );
}
