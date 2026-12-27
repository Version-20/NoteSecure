import React, { useState, useRef } from 'react';
import { Note, UnlockedSession, DefaultLockConfig, BiometricSettings } from '../types';
import {
  Lock,
  Unlock,
  Plus,
  Search,
  Pin,
  Settings,
  X,
  FileText,
  Trash2,
  Check,
  CheckSquare,
  Image as ImageIcon,
  Paperclip,
  Fingerprint,
} from 'lucide-react';
import { triggerHaptic } from '../utils/crypto';
import { isBiometricLinkedForNote } from '../utils/biometrics';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { PWAInstallButton } from './PWAInstallButton';
import { getPlainTextSnippet } from '../utils/textFormatting';

interface NotesListProps {
  notes: Note[];
  unlockedSession: UnlockedSession;
  defaultLock?: DefaultLockConfig;
  biometric?: BiometricSettings;
  onSelectNote: (note: Note) => void;
  onCreateNewNote: (startEncrypted?: boolean) => void;
  onLockAllSession: () => void;
  onOpenPrivacySettings: () => void;
  onDeleteMultipleNotes: (noteIds: string[]) => void;
  onLockMultipleNotes: (noteIds: string[]) => void;
  onDeleteNote?: (noteId: string) => void;
}

type FilterType = 'all' | 'unlocked' | 'encrypted' | 'pinned';

export const NotesList: React.FC<NotesListProps> = ({
  notes,
  unlockedSession,
  biometric,
  onSelectNote,
  onCreateNewNote,
  onLockAllSession,
  onOpenPrivacySettings,
  onDeleteMultipleNotes,
  onLockMultipleNotes,
  onDeleteNote,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');

  // Multi-select state
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const [isConfirmBulkDeleteOpen, setIsConfirmBulkDeleteOpen] = useState<boolean>(false);

  // Long-press detection refs
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef<boolean>(false);

  const unlockedCount = Object.keys(unlockedSession).length;
  const encryptedTotal = notes.filter((n) => n.isEncrypted).length;

  // Filter notes
  const filteredNotes = notes.filter((note) => {
    if (filterType === 'unlocked' && note.isEncrypted) return false;
    if (filterType === 'encrypted' && !note.isEncrypted) return false;
    if (filterType === 'pinned' && !note.isPinned) return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();

    // If note is locked, search only by title (if not masked)
    if (note.isEncrypted) {
      if (note.encryption?.maskTitle) {
        return (note.encryption.maskedTitle || 'Locked Note').toLowerCase().includes(q);
      }
      return note.title.toLowerCase().includes(q);
    }

    // Standard unencrypted note: search title and body
    return (
      note.title.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q)
    );
  });

  // Sort: pinned first, then newest updated
  const sortedNotes = [...filteredNotes].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });

  // Pointer event handlers for long press
  const handlePointerDown = (noteId: string, e: React.PointerEvent) => {
    if (isMultiSelectMode) return;
    didLongPressRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };

    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }

    longPressTimerRef.current = setTimeout(() => {
      didLongPressRef.current = true;
      triggerHaptic('medium');
      setIsMultiSelectMode(true);
      setSelectedNoteIds(new Set([noteId]));
    }, 450);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!startPosRef.current || didLongPressRef.current) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > 8 || dy > 8) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  };

  const handlePointerUp = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerCancel = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Click card handler
  const handleCardClick = (note: Note) => {
    // If long press just triggered, ignore this synthetic click
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }

    if (isMultiSelectMode) {
      triggerHaptic('light');
      setSelectedNoteIds((prev) => {
        const next = new Set(prev);
        if (next.has(note.id)) {
          next.delete(note.id);
        } else {
          next.add(note.id);
        }
        return next;
      });
      return;
    }

    // Normal mode: open note
    onSelectNote(note);
  };

  // Exit multi-select
  const exitMultiSelect = () => {
    setIsMultiSelectMode(false);
    setSelectedNoteIds(new Set());
    triggerHaptic('light');
  };

  // Select all / Deselect all
  const toggleSelectAll = () => {
    triggerHaptic('light');
    const allVisibleIds = sortedNotes.map((n) => n.id);
    const allSelected = allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedNoteIds.has(id));

    if (allSelected) {
      setSelectedNoteIds(new Set());
    } else {
      setSelectedNoteIds(new Set(allVisibleIds));
    }
  };

  // Bulk Delete
  const handleBulkDelete = () => {
    if (selectedNoteIds.size === 0) return;
    triggerHaptic('light');
    setIsConfirmBulkDeleteOpen(true);
  };

  // Bulk Lock
  const handleBulkLock = () => {
    if (selectedNoteIds.size === 0) return;
    triggerHaptic('light');
    onLockMultipleNotes(Array.from(selectedNoteIds));
    // Notice: we can keep selection or close after locking via parent callback
  };

  const allVisibleSelected =
    sortedNotes.length > 0 &&
    sortedNotes.every((n) => selectedNoteIds.has(n.id));

  return (
    <div className="flex flex-col h-full bg-stone-950 text-stone-100">
      {/* App Header or Multi-Select Bar */}
      {isMultiSelectMode ? (
        <header
          id="multiselect-action-bar"
          className="px-4 py-3 bg-stone-900 border-b border-amber-500/30 sticky top-0 z-20 flex items-center justify-between shadow-md"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              id="cancel-multiselect-btn"
              onClick={exitMultiSelect}
              className="w-8 h-8 rounded-lg bg-stone-800 hover:bg-stone-750 text-stone-300 hover:text-stone-100 flex items-center justify-center transition-colors"
              aria-label="Cancel selection"
            >
              <X className="w-4 h-4" />
            </button>
            <div>
              <span className="text-sm font-semibold text-stone-100">
                {selectedNoteIds.size} selected
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              id="select-all-btn"
              onClick={toggleSelectAll}
              className="h-8 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-750 text-stone-300 hover:text-stone-100 text-xs font-medium transition-colors flex items-center gap-1.5"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{allVisibleSelected ? 'Deselect All' : 'Select All'}</span>
            </button>

            <button
              type="button"
              id="multiselect-lock-btn"
              disabled={selectedNoteIds.size === 0}
              onClick={handleBulkLock}
              className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-40 text-stone-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="Lock selected notes"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock ({selectedNoteIds.size})</span>
            </button>

            <button
              type="button"
              id="multiselect-delete-btn"
              disabled={selectedNoteIds.size === 0}
              onClick={handleBulkDelete}
              className="h-8 px-3 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 active:bg-rose-900 disabled:opacity-40 text-rose-300 border border-rose-900/60 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="Delete selected notes"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete ({selectedNoteIds.size})</span>
            </button>
          </div>
        </header>
      ) : (
        <header className="px-4 pt-4 pb-3 border-b border-stone-800/80 bg-stone-950 sticky top-0 z-20 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-100">Notes</h1>
              <p className="text-xs text-stone-400">
                {notes.length} {notes.length === 1 ? 'note' : 'notes'}
                {encryptedTotal > 0 ? ` • ${encryptedTotal} locked` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {unlockedCount > 0 && (
                <button
                  type="button"
                  id="lock-all-button"
                  onClick={() => {
                    triggerHaptic('light');
                    onLockAllSession();
                  }}
                  className="h-9 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
                  title="Lock active notes"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock All</span>
                </button>
              )}

              <PWAInstallButton />

              <button
                type="button"
                id="privacy-settings-button"
                onClick={onOpenPrivacySettings}
                className="w-9 h-9 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 border border-stone-800 flex items-center justify-center transition-colors"
                title="Security & Settings"
                aria-label="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>

              <button
                type="button"
                id="header-create-note-button"
                onClick={() => onCreateNewNote(false)}
                className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>New Note</span>
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              id="notes-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes... (Long press note to multi-select)"
              className="w-full pl-9 pr-8 py-2 bg-stone-900 border border-stone-800 rounded-lg text-stone-200 text-sm focus:outline-none focus:border-stone-600 placeholder:text-stone-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar text-xs">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                filterType === 'all'
                  ? 'bg-stone-200 text-stone-950 font-semibold'
                  : 'bg-stone-900 text-stone-400 hover:text-stone-200 border border-stone-800'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterType('encrypted')}
              className={`px-3 py-1.5 rounded-md font-medium flex items-center gap-1 transition-colors ${
                filterType === 'encrypted'
                  ? 'bg-amber-500 text-stone-950 font-semibold'
                  : 'bg-stone-900 text-stone-400 hover:text-stone-200 border border-stone-800'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Locked ({encryptedTotal})</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterType('unlocked')}
              className={`px-3 py-1.5 rounded-md font-medium flex items-center gap-1 transition-colors ${
                filterType === 'unlocked'
                  ? 'bg-stone-200 text-stone-950 font-semibold'
                  : 'bg-stone-900 text-stone-400 hover:text-stone-200 border border-stone-800'
              }`}
            >
              <Unlock className="w-3 h-3" />
              <span>Open ({notes.length - encryptedTotal})</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterType('pinned')}
              className={`px-3 py-1.5 rounded-md font-medium flex items-center gap-1 transition-colors ${
                filterType === 'pinned'
                  ? 'bg-stone-200 text-stone-950 font-semibold'
                  : 'bg-stone-900 text-stone-400 hover:text-stone-200 border border-stone-800'
              }`}
            >
              <Pin className="w-3 h-3" />
              <span>Pinned</span>
            </button>
          </div>
        </header>
      )}

      {/* Notes List */}
      <main className="flex-1 p-4 overflow-y-auto no-scrollbar">
        {sortedNotes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center text-stone-500">
            <FileText className="w-10 h-10 mb-2 text-stone-700 stroke-[1.5]" />
            <p className="text-sm font-medium text-stone-400">
              {searchQuery ? 'No matching notes' : 'No notes yet'}
            </p>
            <p className="text-xs text-stone-500 mt-1 max-w-xs">
              {searchQuery
                ? 'Try a different search term.'
                : 'Create your first note. Long-press any note to multi-select, delete, or lock.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={() => onCreateNewNote(false)}
                className="mt-4 px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium transition-colors"
              >
                Create note
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {sortedNotes.map((note) => {
              const isSelected = selectedNoteIds.has(note.id);

              let titleToDisplay = note.title || 'Untitled Note';
              if (note.isEncrypted && note.encryption?.maskTitle) {
                titleToDisplay = note.encryption.maskedTitle || 'Locked Note';
              }

              // Check if note has visible images or attachments (either unencrypted, or currently unlocked in memory)
              const sessionImages = unlockedSession[note.id]?.decryptedImages;
              const hasImages =
                (!note.isEncrypted && Boolean(note.images && note.images.length > 0)) ||
                Boolean(sessionImages && sessionImages.length > 0);
              const imageCount =
                (!note.isEncrypted ? note.images?.length : sessionImages?.length) || 0;
              const firstImage = !note.isEncrypted ? note.images?.[0] : sessionImages?.[0];

              const sessionAttachments = unlockedSession[note.id]?.decryptedAttachments;
              const hasAttachments =
                (!note.isEncrypted && Boolean(note.attachments && note.attachments.length > 0)) ||
                Boolean(sessionAttachments && sessionAttachments.length > 0);
              const attachmentCount =
                (!note.isEncrypted ? note.attachments?.length : sessionAttachments?.length) || 0;

              return (
                <div
                  key={note.id}
                  id={`note-card-${note.id}`}
                  onPointerDown={(e) => handlePointerDown(note.id, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerCancel}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => handleCardClick(note)}
                  className={`relative text-left p-3.5 rounded-xl border transition-all cursor-pointer select-none active:scale-[0.99] ${
                    isSelected
                      ? 'bg-amber-500/10 border-amber-500/80 ring-1 ring-amber-500/40'
                      : note.isEncrypted
                      ? 'bg-stone-900/90 border-stone-800 hover:border-amber-500/50 hover:bg-stone-900'
                      : 'bg-stone-900/60 border-stone-800/80 hover:border-stone-700 hover:bg-stone-900'
                  }`}
                >
                  {/* Top row: Multi-select Checkbox or Status indicators & Pin */}
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      {isMultiSelectMode ? (
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                            isSelected
                              ? 'bg-amber-500 text-stone-950 font-bold'
                              : 'border-2 border-stone-600 bg-stone-950/50'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      ) : note.isEncrypted ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span className="capitalize">
                            {note.encryption?.lockType} lock
                          </span>
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-800 text-stone-400">
                          {note.category}
                        </span>
                      )}

                      {isMultiSelectMode && note.isEncrypted && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-medium inline-flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" />
                          <span>Locked</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {note.isPinned && (
                        <Pin className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
                      )}
                      {!isMultiSelectMode && onDeleteNote && (
                        <button
                          type="button"
                          id={`delete-card-${note.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic('light');
                            onDeleteNote(note.id);
                          }}
                          className="p-1 text-stone-500 hover:text-rose-400 rounded transition-colors"
                          title="Delete note"
                          aria-label="Delete note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Title */}
                  <h3 className="text-sm font-semibold text-stone-100 line-clamp-1 mb-1">
                    {titleToDisplay}
                  </h3>

                  {/* Optional Image Preview thumbnail */}
                  {hasImages && firstImage && (
                    <div className="my-2 h-28 rounded-lg overflow-hidden bg-stone-950 border border-stone-800/80 relative">
                      <img
                        src={firstImage.dataUrl}
                        alt="attachment preview"
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      {imageCount > 1 && (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-medium text-stone-200 border border-stone-700/60 flex items-center gap-1 backdrop-blur-xs">
                          <ImageIcon className="w-2.5 h-2.5" />
                          <span>+{imageCount - 1}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Content Preview:
                      CRITICAL: NEVER show body content preview for locked/encrypted notes! */}
                  {note.isEncrypted ? (
                    <div className="pt-0.5 pb-1">
                      <p className="text-xs text-stone-500 flex items-center gap-1.5">
                        {isBiometricLinkedForNote(biometric, note.id) ? (
                          <>
                            <Fingerprint className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Locked • Tap for fingerprint or {note.encryption?.lockType}</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3 text-stone-600 shrink-0" />
                            <span>Locked • Tap to enter {note.encryption?.lockType}</span>
                          </>
                        )}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-stone-400 line-clamp-2 leading-relaxed min-h-[1.5rem]">
                      {note.content ? (
                        getPlainTextSnippet(note.content) || note.content
                      ) : (
                        <span className="text-stone-600 italic">Empty note</span>
                      )}
                    </p>
                  )}

                  {/* Footer: Date & Images badge */}
                  <div className="mt-2.5 pt-2 border-t border-stone-800/60 flex items-center justify-between text-[10px] text-stone-500">
                    <div className="flex items-center gap-2">
                      <span>
                        {new Date(note.updatedAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      {hasImages && (
                        <span className="inline-flex items-center gap-0.5 text-stone-400 bg-stone-800/60 px-1.5 py-0.5 rounded">
                          <ImageIcon className="w-2.5 h-2.5 text-amber-400" />
                          <span>{imageCount}</span>
                        </span>
                      )}
                      {hasAttachments && (
                        <span className="inline-flex items-center gap-0.5 text-stone-400 bg-stone-800/60 px-1.5 py-0.5 rounded">
                          <Paperclip className="w-2.5 h-2.5 text-amber-400" />
                          <span>{attachmentCount}</span>
                        </span>
                      )}
                    </div>
                    {note.isEncrypted && note.encryption?.data.hint && (
                      <span className="text-stone-500 truncate max-w-[130px]">
                        Hint: {note.encryption.data.hint}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Action Button for quick new note on mobile (hidden during multiselect) */}
      {!isMultiSelectMode && (
        <div className="fixed bottom-5 right-5 sm:hidden z-30">
          <button
            type="button"
            id="create-note-fab"
            onClick={() => onCreateNewNote(false)}
            className="w-13 h-13 rounded-full bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 flex items-center justify-center shadow-lg active:scale-95 transition-all"
            aria-label="Create note"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>
        </div>
      )}

      {/* Confirmation modal for bulk deleting notes */}
      <ConfirmDeleteModal
        isOpen={isConfirmBulkDeleteOpen}
        title={`Delete ${selectedNoteIds.size} Note${selectedNoteIds.size === 1 ? '' : 's'}`}
        itemCount={selectedNoteIds.size}
        onCancel={() => setIsConfirmBulkDeleteOpen(false)}
        onConfirm={() => {
          setIsConfirmBulkDeleteOpen(false);
          onDeleteMultipleNotes(Array.from(selectedNoteIds));
          exitMultiSelect();
        }}
      />
    </div>
  );
};
