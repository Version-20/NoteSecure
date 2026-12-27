import React, { useEffect } from 'react';
import { X, Download, Trash2 } from 'lucide-react';
import { NoteImage } from '../types';
import { formatBytes } from '../utils/imageUtils';

interface ImageLightboxModalProps {
  image: NoteImage | null;
  onClose: () => void;
  onDelete?: (imageId: string) => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  image,
  onClose,
  onDelete,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!image) return null;

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = image.dataUrl;
    link.download = image.name || 'note-image.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      id="image-lightbox-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        id="image-lightbox-container"
        className="relative max-w-4xl max-h-[92vh] w-full flex flex-col items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Floating Controls */}
        <div className="w-full flex items-center justify-between pb-3 text-stone-200">
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="text-xs sm:text-sm font-medium text-stone-200 truncate max-w-xs">
              {image.name || 'Attached Image'}
            </span>
            {image.size && (
              <span className="text-[11px] text-stone-400 shrink-0">
                ({formatBytes(image.size)})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              id="lightbox-download-button"
              onClick={handleDownload}
              className="h-8 px-2.5 rounded-lg bg-stone-800/80 hover:bg-stone-700 text-stone-300 hover:text-white border border-stone-700/60 flex items-center gap-1.5 text-xs font-medium transition-colors"
              title="Save image to device"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save</span>
            </button>

            {onDelete && (
              <button
                type="button"
                id="lightbox-delete-button"
                onClick={() => {
                  onDelete(image.id);
                  onClose();
                }}
                className="h-8 px-2.5 rounded-lg bg-stone-800/80 hover:bg-rose-900/60 text-stone-300 hover:text-rose-300 border border-stone-700/60 flex items-center gap-1.5 text-xs font-medium transition-colors"
                title="Remove image from note"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Remove</span>
              </button>
            )}

            <button
              type="button"
              id="lightbox-close-button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-stone-800/80 hover:bg-stone-700 text-stone-300 hover:text-white border border-stone-700/60 flex items-center justify-center transition-colors"
              aria-label="Close image preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Displayed Image */}
        <div className="w-full flex items-center justify-center overflow-hidden rounded-xl bg-stone-950/70 border border-stone-800/80 shadow-2xl max-h-[80vh]">
          <img
            src={image.dataUrl}
            alt={image.name || 'Note attachment'}
            className="max-h-[80vh] w-auto max-w-full object-contain rounded-lg"
          />
        </div>
      </div>
    </div>
  );
};
