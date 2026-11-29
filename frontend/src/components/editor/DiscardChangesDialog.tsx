import { Button } from '../ui/Button';
import { Modal, ModalFooter } from '../ui/Modal';

/**
 * Asked before the node panel loses edits nobody saved: picking another node,
 * clearing the selection, closing the panel, opening another form, going to
 * another screen or changing project.
 */
export function DiscardChangesDialog({
  open,
  onKeepEditing,
  onDiscard,
}: {
  open: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}) {
  return (
    <Modal open={open} onClose={onKeepEditing} title="Hay cambios sin guardar">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-700">
          Los cambios del panel del nodo todavía no se guardaron. Si seguís, se pierden.
        </p>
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
