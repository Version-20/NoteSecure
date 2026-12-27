import React from 'react';
import { Trash2 } from 'lucide-react';

interface ConfirmDeleteModalProps {
  isOpen: boolean;
  title?: string;
  message?: string;
  itemCount?: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  isOpen,
  title = 'Delete Note',
  message,
  itemCount = 1,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  const defaultMsg =
    itemCount > 1
      ? `Permanently delete these ${itemCount} notes? This action cannot be undone.`
      : 'Permanently delete this note? This action cannot be undone.';

  return (
    <div
      id="confirm-delete-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div
        id="confirm-delete-card"
        className="w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-5 text-stone-100 space-y-4 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="flex-1">
            <h3 className="text-base font-semibold text-stone-100">{title}</h3>
            <p className="text-xs text-stone-400 mt-1 leading-relaxed">
              {message || defaultMsg}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-stone-800">
          <button
            type="button"
            id="cancel-delete-btn"
            onClick={onCancel}
            className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-750 text-stone-300 text-xs font-semibold rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            id="confirm-delete-btn"
            onClick={onConfirm}
            className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
};
