import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HoldToConfirmButton } from '@/components/motion';

interface DeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message?: string;
  itemName?: string;
  loading?: boolean;
}

const DeleteConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Delete Item?',
  message,
  itemName,
  loading = false,
}: DeleteConfirmModalProps) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="surface-panel w-full max-w-sm p-6 shadow-2xl animate-origin-menu">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <Trash2 className="h-6 w-6" />
        </div>
        <h3 className="mb-2 text-center text-lg font-semibold text-foreground">{title}</h3>
        <p className="mb-6 text-center text-sm text-muted-foreground">
          {message || (
            <>
              Are you sure you want to delete{' '}
              {itemName ? <span className="font-medium text-foreground">{itemName}</span> : 'this item'}?
              This action cannot be undone.
            </>
          )}
        </p>
        <div className="flex gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={loading}
            className="flex-1"
          >
            Cancel
          </Button>
          <HoldToConfirmButton
            onConfirm={onConfirm}
            disabled={loading}
            variant="destructive"
            holdDurationMs={800}
            holdLabel={loading ? 'Deleting...' : 'Keep holding...'}
            className="flex-1"
          >
            {loading ? 'Deleting...' : 'Hold to Delete'}
          </HoldToConfirmButton>
        </div>
      </div>
    </div>
  );
};

export default DeleteConfirmModal;
