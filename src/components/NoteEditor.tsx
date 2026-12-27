import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Note,
  NoteImage,
  NoteAttachment,
  LockType,
  DefaultLockConfig,
  DefaultSecurityQuestion,
} from '../types';
import {
  ArrowLeft,
  Lock,
  Pin,
  Trash2,
  Check,
  Image as ImageIcon,
  Loader2,
  X,
  Paperclip,
  FileText,
  Video as VideoIcon,
  Presentation,
  File as GenericFileIcon,
  Download,
  Eye,
  Music,
  FileCode,
} from 'lucide-react';
import { LockModal } from './LockModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { ImageLightboxModal } from './ImageLightboxModal';
import { AttachmentViewerModal } from './AttachmentViewerModal';
import { triggerHaptic } from '../utils/crypto';
import { processImageFile } from '../utils/imageUtils';
import {
  processFileAttachment,
  formatFileSize,
  downloadAttachment,
  openAttachmentDirectly,
} from '../utils/fileUtils';
import {
  TextFormattingToolbar,
  ViewMode,
  FontFamily,
  FontSize,
} from './TextFormattingToolbar';
import { MarkdownRenderer } from './MarkdownRenderer';
import { LiveMarkdownEditor, LiveMarkdownEditorHandle } from './LiveMarkdownEditor';
import {
  applyFormat,
  toggleTaskInContent,
  detectActiveFormats,
  ActiveFormats,
} from '../utils/textFormatting';

interface NoteEditorProps {
  note: Note;
  initialPlaintext?: {
    title: string;
    content: string;
    images?: NoteImage[];
    attachments?: NoteAttachment[];
  };
  sessionSecret?: string;
  defaultLock?: DefaultLockConfig;
  defaultSecurityQuestion?: DefaultSecurityQuestion;
  onBack: () => void | Promise<void>;
  onUpdateNote: (
    updatedNote: Note,
    plaintextContent?: string,
    plaintextImages?: NoteImage[],
    plaintextAttachments?: NoteAttachment[]
  ) => void;
  onDeleteNote: (noteId: string) => void;
  onEncryptNote: (
    noteId: string,
    lockType: LockType,
    secret: string,
    maskTitle: boolean,
    maskedTitle?: string,
    hint?: string,
    securityQuestion?: { question: string; answer: string; saveAsDefault?: boolean }
  ) => Promise<void>;
  onRemoveLock: (noteId: string) => Promise<void>;
  onLockSessionNote: (noteId: string) => void | Promise<void>;
  onSaveDefaultLock?: (config: DefaultLockConfig) => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  initialPlaintext,
  defaultLock,
  defaultSecurityQuestion,
  onBack,
  onUpdateNote,
  onDeleteNote,
  onEncryptNote,
  onRemoveLock,
  onLockSessionNote,
  onSaveDefaultLock,
}) => {
  const [title, setTitle] = useState(initialPlaintext?.title ?? note.title);
  const [content, setContent] = useState(
    initialPlaintext?.content ?? (note.isEncrypted ? '' : note.content)
  );
  const [images, setImages] = useState<NoteImage[]>(
    initialPlaintext?.images ?? note.images ?? []
  );
  const [attachments, setAttachments] = useState<NoteAttachment[]>(
    initialPlaintext?.attachments ?? note.attachments ?? []
  );
  const [category, setCategory] = useState(note.category);
  const [isPinned, setIsPinned] = useState(note.isPinned);
  const [isLockModalOpen, setIsLockModalOpen] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [isSavedRecently, setIsSavedRecently] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isProcessingAttachment, setIsProcessingAttachment] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<NoteImage | null>(null);
  const [activeModalAttachment, setActiveModalAttachment] = useState<NoteAttachment | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('edit');
  const [fontFamily, setFontFamily] = useState<FontFamily>(note.fontFamily ?? 'sans');
  const [fontSize, setFontSize] = useState<FontSize>(note.fontSize ?? 'base');
  const [selection, setSelection] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [liveActiveFormats, setLiveActiveFormats] = useState<ActiveFormats>({
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    code: false,
    h1: false,
    h2: false,
    h3: false,
    bullet: false,
    number: false,
    checklist: false,
    quote: false,
    color: null,
  });

  const textareaActiveFormats = useMemo(
    () => detectActiveFormats(content, selection.start, selection.end),
    [content, selection.start, selection.end]
  );

  const activeFormats = viewMode === 'split' ? textareaActiveFormats : liveActiveFormats;

  const updateSelectionFromTextarea = (el: HTMLTextAreaElement) => {
    setSelection({ start: el.selectionStart, end: el.selectionEnd });
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileAttachmentInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const liveEditorRef = useRef<LiveMarkdownEditorHandle>(null);
  const loadedNoteIdRef = useRef<string | null>(null);
  const wasPlaintextLoadedRef = useRef<boolean>(false);

  // Sync state if note changes or initialPlaintext arrives
  useEffect(() => {
    const isNewNote = loadedNoteIdRef.current !== note.id;
    const isFirstPlaintextArrival = !wasPlaintextLoadedRef.current && Boolean(initialPlaintext);

    if (isNewNote || isFirstPlaintextArrival) {
      loadedNoteIdRef.current = note.id;
      wasPlaintextLoadedRef.current = Boolean(initialPlaintext);

      if (initialPlaintext) {
        setTitle(initialPlaintext.title);
        setContent(initialPlaintext.content);
        setImages(initialPlaintext.images || []);
        setAttachments(initialPlaintext.attachments || []);
      } else if (!note.isEncrypted) {
        setTitle(note.title);
        setContent(note.content);
        setImages(note.images || []);
        setAttachments(note.attachments || []);
      }
      setCategory(note.category);
      setIsPinned(note.isPinned);
      if (note.fontFamily) setFontFamily(note.fontFamily);
      if (note.fontSize) setFontSize(note.fontSize);
    }
  }, [
    initialPlaintext,
    note.id,
    note.isEncrypted,
    note.title,
    note.content,
    note.category,
    note.isPinned,
    note.fontFamily,
    note.fontSize,
  ]);

  // Handle local changes
  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    saveChanges(newTitle, content, category, isPinned, images, attachments, fontFamily, fontSize);
  };

  const handleContentChange = (newContent: string) => {
    setContent(newContent);
    saveChanges(title, newContent, category, isPinned, images, attachments, fontFamily, fontSize);
  };

  const saveChanges = (
    currTitle: string,
    currContent: string,
    currCategory: Note['category'],
    currPinned: boolean,
    currImages: NoteImage[],
    currAttachments: NoteAttachment[],
    currFontFamily: FontFamily = fontFamily,
    currFontSize: FontSize = fontSize
  ) => {
    const updated: Note = {
      ...note,
      title: currTitle,
      content: note.isEncrypted ? '' : currContent, // Never store plaintext on encrypted note object
      images: note.isEncrypted ? [] : currImages,
      attachments: note.isEncrypted ? [] : currAttachments,
      category: currCategory,
      isPinned: currPinned,
      fontFamily: currFontFamily,
      fontSize: currFontSize,
      updatedAt: Date.now(),
    };

    onUpdateNote(updated, currContent, currImages, currAttachments);

    const hasAnyContent =
      currTitle.trim().length > 0 ||
      currContent.trim().length > 0 ||
      currImages.length > 0 ||
      currAttachments.length > 0;

    if (hasAnyContent) {
      setIsSavedRecently(true);
      setTimeout(() => setIsSavedRecently(false), 1000);
    } else {
      setIsSavedRecently(false);
    }
  };

  const handleFontFamilyChange = (newFont: FontFamily) => {
    setFontFamily(newFont);
    saveChanges(title, content, category, isPinned, images, attachments, newFont, fontSize);
  };

  const handleFontSizeChange = (newSize: FontSize) => {
    setFontSize(newSize);
    saveChanges(title, content, category, isPinned, images, attachments, fontFamily, newSize);
  };

  const handleFormat = (
    formatType: string,
    extra?: { color?: string; highlightClass?: string; url?: string }
  ) => {
    if (viewMode === 'edit') {
      liveEditorRef.current?.applyFormat(formatType, extra);
      return;
    }

    if (viewMode === 'preview') {
      setViewMode('edit');
      setTimeout(() => {
        liveEditorRef.current?.applyFormat(formatType, extra);
      }, 20);
      return;
    }

    // Split mode uses the raw markdown textarea
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? selection.start ?? content.length;
    const end = textarea?.selectionEnd ?? selection.end ?? content.length;

    const result = applyFormat(content, start, end, formatType, extra);
    handleContentChange(result.newContent);
    setSelection({ start: result.selectionStart, end: result.selectionEnd });

    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(result.selectionStart, result.selectionEnd);
        setSelection({ start: result.selectionStart, end: result.selectionEnd });
      }
    }, 15);
  };

  const handleToggleTask = (lineNumber: number, _completed: boolean, taskText?: string) => {
    const nextContent = toggleTaskInContent(content, lineNumber, taskText);
    handleContentChange(nextContent);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const isModifier = isMac ? e.metaKey : e.ctrlKey;

    if (isModifier) {
      if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        handleFormat('bold');
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        handleFormat('italic');
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        handleFormat('underline');
      } else if (e.shiftKey && (e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        handleFormat('strikethrough');
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const newContent = content.substring(0, start) + '  ' + content.substring(end);
      handleContentChange(newContent);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 2;
          setSelection({ start: start + 2, end: start + 2 });
        }
      }, 0);
    } else if (e.key === 'Enter') {
      const textarea = textareaRef.current;
      if (textarea && textarea.selectionStart === textarea.selectionEnd) {
        const pos = textarea.selectionStart;
        const lineStart = content.lastIndexOf('\n', pos - 1) + 1;
        const lineEnd = content.indexOf('\n', pos);
        const actualLineEnd = lineEnd === -1 ? content.length : lineEnd;
        const currentLine = content.substring(lineStart, actualLineEnd);

        // Check if current line is a bullet, checklist, or numbered list item
        const listMatch = currentLine.match(/^(\s*)(- \[[ x]\]\s+|- |\* |\d+\.\s+)(.*)$/);
        if (listMatch) {
          const [, indent, marker, itemText] = listMatch;
          if (!itemText.trim()) {
            // User pressed Enter on an empty bullet: clean prefix and end list
            e.preventDefault();
            const newContent = content.substring(0, lineStart) + content.substring(actualLineEnd);
            handleContentChange(newContent);
            setTimeout(() => {
              if (textareaRef.current) {
                textareaRef.current.selectionStart = textareaRef.current.selectionEnd = lineStart;
                setSelection({ start: lineStart, end: lineStart });
              }
            }, 0);
            return;
          } else {
            // Auto continue list
            e.preventDefault();
            let nextMarker = marker;
            if (/^\d+\./.test(marker)) {
              const currentNum = parseInt(marker, 10);
              nextMarker = `${currentNum + 1}. `;
            } else if (/^- \[[ x]\]/.test(marker)) {
              nextMarker = '- [ ] ';
            }
            const inserted = `\n${indent}${nextMarker}`;
            const newContent = content.substring(0, pos) + inserted + content.substring(pos);
            handleContentChange(newContent);
            setTimeout(() => {
              if (textareaRef.current) {
                const nextPos = pos + inserted.length;
                textareaRef.current.selectionStart = textareaRef.current.selectionEnd = nextPos;
                setSelection({ start: nextPos, end: nextPos });
              }
            }, 0);
            return;
          }
        }
      }
    }
  };

  const togglePin = () => {
    const nextPinned = !isPinned;
    setIsPinned(nextPinned);
    triggerHaptic('light');
    saveChanges(title, content, category, nextPinned, images, attachments, fontFamily, fontSize);
  };

  // Add general files (video, pdf, doc, ppt, etc.) locally
  const handleAddAttachmentFiles = async (files: FileList | File[]) => {
    setAttachmentError(null);
    if (!files || files.length === 0) return;

    setIsProcessingAttachment(true);
    triggerHaptic('light');

    try {
      const processedList: NoteAttachment[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const processed = await processFileAttachment(file);
        processedList.push(processed);
      }

      const nextAttachments = [...attachments, ...processedList];
      setAttachments(nextAttachments);
      triggerHaptic('success');
      saveChanges(title, content, category, isPinned, images, nextAttachments);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error processing file attachment.';
      setAttachmentError(msg);
      triggerHaptic('error');
    } finally {
      setIsProcessingAttachment(false);
    }
  };

  const handleRemoveAttachment = (attachmentId: string) => {
    const nextAttachments = attachments.filter((att) => att.id !== attachmentId);
    setAttachments(nextAttachments);
    triggerHaptic('light');
    saveChanges(title, content, category, isPinned, images, nextAttachments);
  };

  // Add images locally
  const handleAddFiles = async (files: FileList | File[]) => {
    setImageError(null);
    setAttachmentError(null);
    const imageFiles: File[] = [];
    const otherFiles: File[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.type.startsWith('image/')) {
        imageFiles.push(file);
      } else {
        otherFiles.push(file);
      }
    }

    // Process non-image files (video, pdf, doc, ppt, etc.)
    if (otherFiles.length > 0) {
      await handleAddAttachmentFiles(otherFiles);
    }

    if (imageFiles.length === 0) return;

    setIsProcessingImage(true);
    triggerHaptic('light');

    try {
      const processedList: NoteImage[] = [];
      for (const file of imageFiles) {
        const processed = await processImageFile(file);
        processedList.push(processed);
      }

      const nextImages = [...images, ...processedList];
      setImages(nextImages);
      triggerHaptic('success');
      saveChanges(title, content, category, isPinned, nextImages, attachments);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error processing image.';
      setImageError(msg);
      triggerHaptic('error');
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleRemoveImage = (imageId: string) => {
    const nextImages = images.filter((img) => img.id !== imageId);
    setImages(nextImages);
    triggerHaptic('light');
    saveChanges(title, content, category, isPinned, nextImages, attachments);
  };

  // Drag and drop handler
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleAddFiles(e.dataTransfer.files);
    }
  };

  // Paste image handler (Ctrl+V / Cmd+V directly in note)
  const handlePaste = (e: React.ClipboardEvent) => {
    if (e.clipboardData && e.clipboardData.files && e.clipboardData.files.length > 0) {
      const files = Array.from(e.clipboardData.files) as File[];
      const pastedImages = files.filter((f) => f.type.startsWith('image/'));
      if (pastedImages.length > 0) {
        e.preventDefault();
        handleAddFiles(pastedImages);
      }
    }
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

  return (
    <div
      className={`flex flex-col h-full bg-stone-950 text-stone-100 ${
        isDraggingOver ? 'ring-2 ring-amber-400/50' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
      }}
      onDrop={handleDrop}
      onPaste={handlePaste}
    >
      {/* Hidden file input for adding images */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Hidden file input for adding general files (video, pdf, ppt, doc) */}
      <input
        ref={fileAttachmentInputRef}
        type="file"
        accept="video/*,.pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddAttachmentFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Top Navigation Bar */}
      <header className="px-4 py-2.5 bg-stone-950 border-b border-stone-800 flex items-center justify-between sticky top-0 z-20">
        <button
          type="button"
          id="editor-back-button"
          onClick={onBack}
          className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-850 text-stone-300 hover:text-stone-100 border border-stone-800 flex items-center gap-1.5 text-xs font-medium transition-colors"
          title="Back to notes (locks encrypted note)"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Notes</span>
        </button>

        {/* Header Actions */}
        <div className="flex items-center gap-1.5">
          {/* Add Image Button */}
          <button
            type="button"
            id="editor-add-image-button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingImage}
            className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-850 text-stone-300 hover:text-stone-100 border border-stone-800 flex items-center gap-1.5 text-xs font-medium transition-colors"
            title="Attach image from device (100% local)"
          >
            {isProcessingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span className="hidden sm:inline">Add Image</span>
          </button>

          {/* Attach File Button (Video, PDF, PPT, DOC) */}
          <button
            type="button"
            id="editor-attach-file-button"
            onClick={() => fileAttachmentInputRef.current?.click()}
            disabled={isProcessingAttachment}
            className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-850 text-stone-300 hover:text-stone-100 border border-stone-800 flex items-center gap-1.5 text-xs font-medium transition-colors"
            title="Attach files (Video, PPT, DOC, PDF) from local device (100% local)"
          >
            {isProcessingAttachment ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            ) : (
              <Paperclip className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span className="hidden sm:inline">Attach File</span>
          </button>

          {/* Lock / Encrypt button */}
          {note.isEncrypted ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                id="editor-change-lock-button"
                onClick={() => setIsLockModalOpen(true)}
                className="h-9 px-2.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
                title="Lock settings"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="capitalize">{note.encryption?.lockType}</span>
              </button>

              <button
                type="button"
                id="editor-lock-now-button"
                onClick={async () => {
                  triggerHaptic('light');
                  await onLockSessionNote(note.id);
                }}
                className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium flex items-center gap-1 transition-colors"
                title="Lock and exit"
              >
                <span>Lock now</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              id="editor-encrypt-note-button"
              onClick={() => setIsLockModalOpen(true)}
              className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-stone-100 text-xs font-medium flex items-center gap-1.5 transition-colors"
              title="Lock this note with PIN, Pattern, or Password"
            >
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Lock note</span>
            </button>
          )}

          {/* Pin toggle */}
          <button
            type="button"
            id="editor-pin-button"
            onClick={togglePin}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
              isPinned
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
            title={isPinned ? 'Unpin note' : 'Pin note to top'}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>

          {/* Delete note */}
          <button
            type="button"
            id="editor-delete-button"
            onClick={() => setIsConfirmDeleteOpen(true)}
            className="w-9 h-9 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-rose-400 flex items-center justify-center transition-colors"
            title="Delete note"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Text Customization & Formatting Toolbar */}
      <TextFormattingToolbar
        onFormat={handleFormat}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        fontFamily={fontFamily}
        onFontFamilyChange={handleFontFamilyChange}
        fontSize={fontSize}
        onFontSizeChange={handleFontSizeChange}
        activeFormats={activeFormats}
      />

      {/* Editor Content Area */}
      <div
        className={`flex-1 flex flex-col p-4 overflow-y-auto no-scrollbar mx-auto w-full transition-all duration-200 ${
          viewMode === 'split' ? 'max-w-5xl' : 'max-w-2xl'
        }`}
      >
        {/* Error notification if image failed */}
        {imageError && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-900/60 text-rose-300 text-xs flex items-center justify-between">
            <span>{imageError}</span>
            <button
              type="button"
              onClick={() => setImageError(null)}
              className="p-1 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Error notification if file attachment failed */}
        {attachmentError && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-900/60 text-rose-300 text-xs flex items-center justify-between">
            <span>{attachmentError}</span>
            <button
              type="button"
              onClick={() => setAttachmentError(null)}
              className="p-1 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Category & Save Status Row */}
        <div className="flex items-center justify-between text-xs mb-3">
          <select
            value={category}
            onChange={(e) => {
              const cat = e.target.value as Note['category'];
              setCategory(cat);
              saveChanges(title, content, cat, isPinned, images, attachments);
            }}
            className="bg-stone-900 border border-stone-800 rounded-md px-2 py-1 text-xs text-stone-300 focus:outline-none focus:border-stone-600"
          >
            <option value="Personal">Personal</option>
            <option value="Work">Work</option>
            <option value="Private">Private</option>
            <option value="Ideas">Ideas</option>
            <option value="General">General</option>
          </select>

          <div className="flex items-center gap-2">
            {images.length > 0 && (
              <span className="text-[11px] text-stone-500 flex items-center gap-1">
                <ImageIcon className="w-3 h-3 text-stone-400" />
                <span>{images.length} image{images.length === 1 ? '' : 's'}</span>
              </span>
            )}
            {attachments.length > 0 && (
              <span className="text-[11px] text-stone-500 flex items-center gap-1">
                <Paperclip className="w-3 h-3 text-amber-400" />
                <span>{attachments.length} file{attachments.length === 1 ? '' : 's'}</span>
              </span>
            )}
            {isSavedRecently && (
              <span className="text-[11px] text-stone-400 flex items-center gap-1">
                <Check className="w-3 h-3 text-emerald-400" /> {note.isEncrypted ? 'Encrypted & Saved' : 'Saved'}
              </span>
            )}
          </div>
        </div>

        {/* Note Title Input */}
        <input
          type="text"
          id="editor-title-input"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Title"
          className="w-full bg-transparent text-stone-100 text-xl font-bold placeholder:text-stone-600 focus:outline-none mb-3"
        />

        {/* Attached Files Gallery (Video, PPT, DOC, PDF, etc.) */}
        {attachments.length > 0 && (
          <div className="mb-4 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-stone-400">
              <span className="flex items-center gap-1.5 font-medium">
                <Paperclip className="w-3.5 h-3.5 text-amber-400/90" />
                <span>Attached Files ({attachments.length})</span>
              </span>
              <span className="text-[10px] text-stone-500">Stored on-device</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {attachments.map((att) => {
                const getMeta = () => {
                  switch (att.type) {
                    case 'video':
                      return {
                        icon: <VideoIcon className="w-4 h-4 text-purple-400 shrink-0" />,
                        badge: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
                        tag: 'VIDEO',
                      };
                    case 'audio':
                      return {
                        icon: <Music className="w-4 h-4 text-emerald-400 shrink-0" />,
                        badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                        tag: 'AUDIO',
                      };
                    case 'text':
                      return {
                        icon: <FileCode className="w-4 h-4 text-cyan-400 shrink-0" />,
                        badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
                        tag: 'TEXT',
                      };
                    case 'pdf':
                      return {
                        icon: <FileText className="w-4 h-4 text-rose-400 shrink-0" />,
                        badge: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
                        tag: 'PDF',
                      };
                    case 'ppt':
                      return {
                        icon: <Presentation className="w-4 h-4 text-orange-400 shrink-0" />,
                        badge: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
                        tag: 'PPT',
                      };
                    case 'doc':
                      return {
                        icon: <FileText className="w-4 h-4 text-blue-400 shrink-0" />,
                        badge: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                        tag: 'DOC',
                      };
                    default:
                      return {
                        icon: <GenericFileIcon className="w-4 h-4 text-stone-400 shrink-0" />,
                        badge: 'bg-stone-800 text-stone-400 border-stone-700',
                        tag: 'FILE',
                      };
                  }
                };

                const meta = getMeta();

                return (
                  <div
                    key={att.id}
                    onClick={() => setActiveModalAttachment(att)}
                    className="group relative flex items-center justify-between p-2.5 rounded-xl bg-stone-900/90 border border-stone-800 hover:border-stone-700 transition-all cursor-pointer select-none shadow-xs hover:bg-stone-900"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <div className="p-2 rounded-lg bg-stone-950 border border-stone-800 shrink-0">
                        {meta.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[9px] px-1 py-0.2 rounded border font-semibold tracking-wider ${meta.badge}`}
                          >
                            {meta.tag}
                          </span>
                          <p className="text-xs font-medium text-stone-200 truncate">
                            {att.name}
                          </p>
                        </div>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {formatFileSize(att.size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAttachmentDirectly(att);
                        }}
                        className="p-1.5 rounded-lg bg-stone-950/80 hover:bg-stone-800 text-stone-400 hover:text-stone-200 transition-colors"
                        title="Open file directly in viewer"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-400" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveAttachment(att.id);
                        }}
                        className="p-1.5 rounded-lg bg-stone-950/80 hover:bg-rose-950/50 text-stone-400 hover:text-rose-400 transition-colors"
                        title="Remove file"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Attached Images Gallery */}
        {images.length > 0 && (
          <div className="mb-4 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-stone-400">
              <span className="flex items-center gap-1.5 font-medium">
                <ImageIcon className="w-3.5 h-3.5 text-amber-400/90" />
                <span>Attached Images ({images.length})</span>
              </span>
              <span className="text-[10px] text-stone-500">Stored on-device only</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {images.map((img) => (
                <div
                  key={img.id}
                  className="group relative aspect-4/3 rounded-xl overflow-hidden bg-stone-900 border border-stone-800 shadow-xs hover:border-stone-700 transition-all cursor-pointer"
                  onClick={() => setLightboxImage(img)}
                >
                  <img
                    src={img.dataUrl}
                    alt={img.name || 'Note attachment'}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                    loading="lazy"
                  />
                  {/* Subtle overlay on hover */}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2 justify-between pointer-events-none">
                    <span className="text-[10px] text-stone-200 truncate max-w-[100px]">
                      {img.name || 'Image'}
                    </span>
                  </div>

                  {/* Remove image button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveImage(img.id);
                    }}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-stone-950/85 hover:bg-rose-900/90 text-stone-300 hover:text-rose-200 flex items-center justify-center border border-stone-700/60 shadow-xs transition-colors z-10"
                    title="Remove image"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Note Body: Edit (Live Rich Editor) / Preview / Split */}
        {viewMode === 'edit' && (
          <LiveMarkdownEditor
            ref={liveEditorRef}
            value={content}
            onChange={handleContentChange}
            onActiveFormatsChange={setLiveActiveFormats}
            fontFamily={fontFamily}
            fontSize={fontSize}
            placeholder="Start typing or click H1–H3, Bold, Color, Checkbox above..."
          />
        )}

        {viewMode === 'preview' && (
          <div className="w-full flex-1 min-h-[350px] p-4 rounded-xl bg-stone-900/40 border border-stone-800/80 overflow-y-auto">
            {content.trim() ? (
              <MarkdownRenderer
                content={content}
                onToggleTask={handleToggleTask}
                fontFamily={fontFamily}
                fontSize={fontSize}
              />
            ) : (
              <div className="text-center py-16 text-stone-600 text-xs">
                <p>No content in this note yet.</p>
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className="mt-2 text-amber-400 hover:underline font-medium"
                >
                  Switch to Edit mode to write or format text
                </button>
              </div>
            )}
          </div>
        )}

        {viewMode === 'split' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-[350px]">
            <div className="flex flex-col">
              <div className="text-[10px] uppercase font-semibold tracking-wider text-stone-500 mb-1 px-1 flex items-center justify-between">
                <span>Markdown Editor</span>
                <span className="text-stone-600 font-normal">Auto-renders</span>
              </div>
              <textarea
                ref={textareaRef}
                id="editor-body-textarea"
                value={content}
                onChange={(e) => handleContentChange(e.target.value)}
                onKeyDown={handleKeyDown}
                onSelect={(e) => updateSelectionFromTextarea(e.currentTarget)}
                onClick={(e) => updateSelectionFromTextarea(e.currentTarget)}
                onKeyUp={(e) => updateSelectionFromTextarea(e.currentTarget)}
                placeholder="Start typing here..."
                className={`w-full flex-1 min-h-[320px] p-3 rounded-xl bg-stone-900/30 border border-stone-800 text-stone-200 leading-relaxed placeholder:text-stone-600 focus:outline-none focus:border-stone-700 resize-none ${
                  fontFamily === 'serif' ? 'font-serif' : fontFamily === 'mono' ? 'font-mono' : 'font-sans'
                } ${
                  fontSize === 'sm' ? 'text-xs' : fontSize === 'lg' ? 'text-base' : 'text-sm'
                }`}
              />
            </div>
            <div className="flex flex-col">
              <div className="text-[10px] uppercase font-semibold tracking-wider text-stone-500 mb-1 px-1 flex items-center justify-between">
                <span>Live Formatted Preview</span>
                <span className="text-stone-600 font-normal">Interactive</span>
              </div>
              <div className="flex-1 min-h-[320px] p-4 rounded-xl bg-stone-900/40 border border-stone-800 overflow-y-auto">
                <MarkdownRenderer
                  content={content || '*Live preview appears here as you type...*'}
                  onToggleTask={handleToggleTask}
                  fontFamily={fontFamily}
                  fontSize={fontSize}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Editor Footer */}
      <footer className="px-4 py-2 border-t border-stone-800/80 text-[11px] text-stone-500 flex items-center justify-between">
        <span>
          {new Date(note.updatedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
        <div className="flex items-center gap-3">
          {attachments.length > 0 && (
            <span>
              {attachments.length} {attachments.length === 1 ? 'file' : 'files'}
            </span>
          )}
          {images.length > 0 && <span>{images.length} {images.length === 1 ? 'image' : 'images'}</span>}
          <span>{wordCount} words</span>
        </div>
      </footer>

      {/* Attachment Viewer Modal (Video, PDF, Presentation, Doc) */}
      <AttachmentViewerModal
        attachment={activeModalAttachment}
        onClose={() => setActiveModalAttachment(null)}
        onDelete={handleRemoveAttachment}
      />

      {/* Full-Screen Image Lightbox Modal */}
      <ImageLightboxModal
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
        onDelete={handleRemoveImage}
      />

      {/* Lock Setup / Modify Modal */}
      <LockModal
        note={note}
        currentPlaintext={{ title, content }}
        isOpen={isLockModalOpen}
        defaultLock={defaultLock}
        defaultSecurityQuestion={defaultSecurityQuestion}
        onClose={() => setIsLockModalOpen(false)}
        onApplyLock={async (lockType, secret, maskTitle, maskedTitle, hint, _setAsDefault, securityQuestion) => {
          await onEncryptNote(note.id, lockType, secret, maskTitle, maskedTitle, hint, securityQuestion);
        }}
        onSaveDefaultLock={onSaveDefaultLock}
        onRemoveLock={
          note.isEncrypted
            ? async () => {
                await onRemoveLock(note.id);
              }
            : undefined
        }
      />

      <ConfirmDeleteModal
        isOpen={isConfirmDeleteOpen}
        title="Delete Note"
        message="Permanently delete this note? This action cannot be undone."
        onCancel={() => setIsConfirmDeleteOpen(false)}
        onConfirm={() => {
          setIsConfirmDeleteOpen(false);
          onDeleteNote(note.id);
          onBack();
        }}
      />
    </div>
  );
};
