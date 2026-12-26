import { Button } from './ui/Button';

/**
 * AdminDeleteModal — Shared confirmation modal for deleting cards/users.
 */
export default function AdminDeleteModal({ deleteTarget, deleteType, onCancel, onConfirm }) {
  if (!deleteTarget) return null;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>⚠ Delete {deleteType === 'user' ? 'User' : 'Card'}</h2>
        <p>Are you sure? This action cannot be undone.</p>
        <div className="modal-actions">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} id="btn-confirm-delete">
            🗑 Delete
          </Button>
        </div>
      </div>
    </div>
  );
}
