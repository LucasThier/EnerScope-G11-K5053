import { Button } from '../ui/Button';
import { Modal, ModalFooter } from '../ui/Modal';

interface DeleteElementsDialogProps {
  /** `null` keeps the dialog closed. */
  description: { title: string; message: string } | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirms deleting nodes or connections from the value chain. */
export function DeleteElementsDialog({ description, onConfirm, onCancel }: DeleteElementsDialogProps) {
  return (
    <Modal open={description !== null} onClose={onCancel} title={description?.title ?? ''}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-700">{description?.message}</p>
        {/* Cancel goes first: the modal focuses the first control of its body. */}
        <ModalFooter>
          <Button variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            Eliminar
          </Button>
        </ModalFooter>
      </div>
    </Modal>
  );
}
