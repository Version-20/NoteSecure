import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Note,
  NoteImage,
  NoteAttachment,
  UnlockedSession,
  SecuritySettings,
  LockType,
  DefaultLockConfig,
  BiometricSettings,
} from './types';
import {
  getInitialNotes,
  saveNotes,
  getSettings,
  saveSettings,
  DEFAULT_SETTINGS,
} from './utils/storage';
import { encryptNoteData } from './utils/crypto';
import {
  sealNoteSecretForBiometric,
  sealDefaultSecretForBiometric,
  unlinkNoteFromBiometric,
} from './utils/biometrics';
import { NotesList } from './components/NotesList';
import { NoteEditor } from './components/NoteEditor';
import { UnlockModal } from './components/UnlockModal';
import { PrivacySettingsModal } from './components/PrivacySettingsModal';
import { LockModal } from './components/LockModal';
import { EncryptedDeleteModal } from './components/EncryptedDeleteModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { OfflineIndicator } from './components/OfflineIndicator';

export default function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [settings, setSettings] = useState<SecuritySettings>(DEFAULT_SETTINGS);

  // Active view: 'list' | 'editor'
  const [view, setView] = useState<'list' | 'editor'>('list');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  // Session memory for decrypted notes (cleared on lock or exit to list)
  const [unlockedSession, setUnlockedSession] = useState<UnlockedSession>({});
  const unlockedSessionRef = useRef<UnlockedSession>({});
  const notesRef = useRef<Note[]>([]);
  const settingsRef = useRef<SecuritySettings>(DEFAULT_SETTINGS);
  const pendingEncryptionTimersRef = useRef<Record<string, NodeJS.Timeout>>({});

  // Synchronize refs with state so async callbacks and flushes always read freshest data
  useEffect(() => {
    unlockedSessionRef.current = unlockedSession;
  }, [unlockedSession]);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const handleUpdateBiometric = useCallback((nextBiometric: BiometricSettings | undefined) => {
    setSettings((prev) => {
      const next: SecuritySettings = {
        ...prev,
        biometric: nextBiometric,
      };
      settingsRef.current = next;
      saveSettings(next);
      return next;
    });
  }, []);

  const syncBiometricSealNote = useCallback(
    async (noteId: string, secret: string) => {
      const currentBio = settingsRef.current.biometric;
      if (!currentBio?.enabled) return;
      try {
        const updatedBio = await sealNoteSecretForBiometric(currentBio, noteId, secret);
        handleUpdateBiometric(updatedBio);
      } catch {
        // Non-fatal: passcode unlock continues normally
      }
    },
    [handleUpdateBiometric]
  );

  const syncBiometricUnlinkNotes = useCallback(
    (noteIds: string[]) => {
      let currentBio = settingsRef.current.biometric;
      if (!currentBio?.enabled) return;
      for (const id of noteIds) {
        currentBio = unlinkNoteFromBiometric(currentBio, id);
      }
      handleUpdateBiometric(currentBio);
    },
    [handleUpdateBiometric]
  );

  // Modals
  const [unlockTargetNote, setUnlockTargetNote] = useState<Note | null>(null);
  const [isPrivacySettingsOpen, setIsPrivacySettingsOpen] = useState(false);
  const [batchLockTargetIds, setBatchLockTargetIds] = useState<string[] | null>(null);

  // Outside deletion modals & queues
  const [encryptedDeleteTargetNote, setEncryptedDeleteTargetNote] = useState<Note | null>(null);
  const [confirmDeleteOutsideTargetNote, setConfirmDeleteOutsideTargetNote] = useState<Note | null>(null);
  const [pendingBulkDeleteQueue, setPendingBulkDeleteQueue] = useState<{
    unencryptedIds: string[];
    remainingEncrypted: Note[];
  } | null>(null);

  // Inactivity tracking for auto-lock
  const lastActivityRef = useRef<number>(Date.now());

  // Re-encrypt note payload on-device and persist to encrypted disk storage
  const persistEncryptedNoteChanges = useCallback(
    async (
      noteId: string,
      payload: {
        title: string;
        content: string;
        images: NoteImage[];
        attachments: NoteAttachment[];
      },
      secret: string,
      hint?: string,
      meta?: Partial<Note>
    ) => {
      try {
        const encryptedPayload = await encryptNoteData(payload, secret, hint);

        setNotes((prevNotes) => {
          const next = prevNotes.map((n) => {
            if (n.id !== noteId) return n;
            return {
              ...n,
              ...meta,
              isEncrypted: true,
              content: '', // Zero plaintext in persistent storage
              images: [], // Zero plaintext images in persistent storage
              attachments: [], // Zero plaintext attachments in persistent storage
              encryption: {
                ...n.encryption!,
                data: encryptedPayload,
              },
              updatedAt: Date.now(),
            };
          });
          notesRef.current = next;
          saveNotes(next);
          return next;
        });
      } catch (err) {
        console.error('Failed to persist encrypted note changes:', err);
      }
    },
    []
  );

  // Flush any pending encryption timer and immediately encrypt/save note changes
  const flushPendingEncryption = useCallback(
    async (noteId: string) => {
      if (pendingEncryptionTimersRef.current[noteId]) {
        clearTimeout(pendingEncryptionTimersRef.current[noteId]);
        delete pendingEncryptionTimersRef.current[noteId];
      }

      const session = unlockedSessionRef.current[noteId];
      const targetNote = notesRef.current.find((n) => n.id === noteId);

      if (session && targetNote && targetNote.isEncrypted && session.secret) {
        const payload = {
          title: session.decryptedTitle,
          content: session.decryptedContent,
          images: session.decryptedImages || [],
          attachments: session.decryptedAttachments || [],
        };
        const hint = targetNote.encryption?.data.hint;
        const isMasked = targetNote.encryption?.maskTitle;
        const displayedTitle = isMasked
          ? targetNote.encryption?.maskedTitle || 'Locked Note'
          : session.decryptedTitle;

        await persistEncryptedNoteChanges(
          noteId,
          payload,
          session.secret,
          hint,
          {
            category: targetNote.category,
            isPinned: targetNote.isPinned,
            title: displayedTitle,
          }
        );
      }
    },
    [persistEncryptedNoteChanges]
  );

  // Load initial notes & settings on mount
  useEffect(() => {
    async function loadData() {
      try {
        const loadedNotes = await getInitialNotes();
        setNotes(loadedNotes);
        notesRef.current = loadedNotes;
        const loadedSettings = getSettings();
        setSettings(loadedSettings);
      } catch (err) {
        console.error('Error loading initial notes:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Lock all active memory sessions after flushing unsaved encrypted modifications
  const lockAllSession = useCallback(async () => {
    // If active note is empty, discard it
    if (activeNoteId) {
      const current = notesRef.current.find((n) => n.id === activeNoteId);
      const session = unlockedSessionRef.current[activeNoteId];
      const title = (session?.decryptedTitle ?? current?.title ?? '').trim();
      const content = (session?.decryptedContent ?? current?.content ?? '').trim();
      const images = session?.decryptedImages ?? current?.images ?? [];
      const attachments = session?.decryptedAttachments ?? current?.attachments ?? [];
      if (!title && !content && images.length === 0 && attachments.length === 0) {
        setNotes((prevNotes) => {
          const next = prevNotes.filter((n) => n.id !== activeNoteId);
          notesRef.current = next;
          saveNotes(next);
          return next;
        });
      }
    }

    const activeIds = Object.keys(unlockedSessionRef.current);
    for (const id of activeIds) {
      await flushPendingEncryption(id);
    }
    setUnlockedSession({});
    unlockedSessionRef.current = {};
  }, [activeNoteId, flushPendingEncryption]);

  // Inactivity timer & Tab visibility handlers & window beforeunload
  useEffect(() => {
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
    };

    window.addEventListener('mousemove', handleActivity);
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('touchstart', handleActivity);

    const handleBeforeUnload = () => {
      const activeIds = Object.keys(unlockedSessionRef.current);
      for (const id of activeIds) {
        flushPendingEncryption(id);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    const interval = setInterval(() => {
      if (settings.autoLockMinutes <= 0) return; // 'Never' or 0

      const elapsedMinutes = (Date.now() - lastActivityRef.current) / (1000 * 60);
      if (elapsedMinutes >= settings.autoLockMinutes) {
        if (view === 'editor' && activeNoteId) {
          const current = notesRef.current.find((n) => n.id === activeNoteId);
          const session = unlockedSessionRef.current[activeNoteId];
          const title = (session?.decryptedTitle ?? current?.title ?? '').trim();
          const content = (session?.decryptedContent ?? current?.content ?? '').trim();
          const images = session?.decryptedImages ?? current?.images ?? [];
          const attachments = session?.decryptedAttachments ?? current?.attachments ?? [];
          if (!title && !content && images.length === 0 && attachments.length === 0) {
            setNotes((prevNotes) => {
              const next = prevNotes.filter((n) => n.id !== activeNoteId);
              notesRef.current = next;
              saveNotes(next);
              return next;
            });
          }
        }

        lockAllSession();
        // If currently in an encrypted note editor, return to list for security
        if (view === 'editor' && activeNoteId) {
          const current = notesRef.current.find((n) => n.id === activeNoteId);
          if (current?.isEncrypted) {
            setView('list');
            setActiveNoteId(null);
          }
        }
      }
    }, 10000);

    const handleVisibilityChange = () => {
      if (document.hidden && settings.lockOnVisibilityHidden) {
        if (view === 'editor' && activeNoteId) {
          const current = notesRef.current.find((n) => n.id === activeNoteId);
          const session = unlockedSessionRef.current[activeNoteId];
          const title = (session?.decryptedTitle ?? current?.title ?? '').trim();
          const content = (session?.decryptedContent ?? current?.content ?? '').trim();
          const images = session?.decryptedImages ?? current?.images ?? [];
          const attachments = session?.decryptedAttachments ?? current?.attachments ?? [];
          if (!title && !content && images.length === 0 && attachments.length === 0) {
            setNotes((prevNotes) => {
              const next = prevNotes.filter((n) => n.id !== activeNoteId);
              notesRef.current = next;
              saveNotes(next);
              return next;
            });
          }
        }

        lockAllSession();
        if (view === 'editor' && activeNoteId) {
          const current = notesRef.current.find((n) => n.id === activeNoteId);
          if (current?.isEncrypted) {
            setView('list');
            setActiveNoteId(null);
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(interval);
    };
  }, [
    settings.autoLockMinutes,
    settings.lockOnVisibilityHidden,
    lockAllSession,
    flushPendingEncryption,
    view,
    activeNoteId,
  ]);

  // Sync theme mode (Dark mode is default)
  useEffect(() => {
    const isDark = settings.darkMode !== false;
    const root = document.documentElement;
    const body = document.body;
    if (isDark) {
      root.classList.add('dark');
      root.classList.remove('light');
      root.setAttribute('data-theme', 'dark');
      body.classList.add('dark');
      body.classList.remove('light');
    } else {
      root.classList.add('light');
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
      body.classList.add('light');
      body.classList.remove('dark');
    }
  }, [settings.darkMode]);

  // Handle Theme Toggle with clean, smooth transition
  const handleToggleTheme = (nextMode: boolean) => {
    const updated = { ...settings, darkMode: nextMode };
    setSettings(updated);
    saveSettings(updated);
  };

  // Handle note selection from list
  const handleSelectNote = (note: Note) => {
    if (note.isEncrypted) {
      const activeSession = unlockedSession[note.id];
      if (activeSession) {
        // Already unlocked in memory session
        setActiveNoteId(note.id);
        setView('editor');
      } else {
        // Needs passcode unlock prompt
        setUnlockTargetNote(note);
      }
    } else {
      setActiveNoteId(note.id);
      setView('editor');
    }
  };

  // Successful decryption from UnlockModal
  const handleUnlockSuccess = (
    noteId: string,
    secret: string,
    decryptedTitle: string,
    decryptedContent: string,
    decryptedImages?: NoteImage[],
    decryptedAttachments?: NoteAttachment[],
    viaBiometric?: boolean
  ) => {
    setUnlockedSession((prev) => {
      const next = {
        ...prev,
        [noteId]: {
          secret,
          decryptedTitle,
          decryptedContent,
          decryptedImages: decryptedImages || [],
          decryptedAttachments: decryptedAttachments || [],
          unlockedAt: Date.now(),
        },
      };
      unlockedSessionRef.current = next;
      return next;
    });

    setUnlockTargetNote(null);
    setActiveNoteId(noteId);
    setView('editor');

    // Automatically link unlocked note to fingerprint vault when unlocked with passcode
    if (!viaBiometric && settingsRef.current.biometric?.enabled) {
      void syncBiometricSealNote(noteId, secret);
    }
  };

  // Create new note
  const handleCreateNewNote = (startEncrypted: boolean = false) => {
    const newNoteId = 'note-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
    const newNote: Note = {
      id: newNoteId,
      title: '',
      content: '',
      isEncrypted: startEncrypted,
      category: startEncrypted ? 'Private' : 'General',
      color: 'stone',
      isPinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const updatedNotes = [newNote, ...notes];
    notesRef.current = updatedNotes;
    setNotes(updatedNotes);
    // Note: Do not save empty note to disk storage yet. It is only saved once the user adds text or title.

    setActiveNoteId(newNoteId);
    setView('editor');
  };

  // Back to list from editor
  const handleBackToList = async () => {
    if (activeNoteId) {
      const current = notesRef.current.find((n) => n.id === activeNoteId);
      const session = unlockedSessionRef.current[activeNoteId];
      const title = (session?.decryptedTitle ?? current?.title ?? '').trim();
      const content = (session?.decryptedContent ?? current?.content ?? '').trim();
      const images = session?.decryptedImages ?? current?.images ?? [];
      const attachments = session?.decryptedAttachments ?? current?.attachments ?? [];

      const isEmpty = !title && !content && images.length === 0 && attachments.length === 0;

      if (isEmpty) {
        // Discard empty note: don't save it!
        if (pendingEncryptionTimersRef.current[activeNoteId]) {
          clearTimeout(pendingEncryptionTimersRef.current[activeNoteId]);
          delete pendingEncryptionTimersRef.current[activeNoteId];
        }

        setNotes((prevNotes) => {
          const next = prevNotes.filter((n) => n.id !== activeNoteId);
          notesRef.current = next;
          saveNotes(next);
          return next;
        });

        setUnlockedSession((prev) => {
          const next = { ...prev };
          delete next[activeNoteId];
          unlockedSessionRef.current = next;
          return next;
        });
      } else {
        if (current?.isEncrypted) {
          // Guarantee all pending image/attachment/content encryptions are fully written to storage
          await flushPendingEncryption(activeNoteId);

          setUnlockedSession((prev) => {
            const next = { ...prev };
            delete next[activeNoteId];
            unlockedSessionRef.current = next;
            return next;
          });
        }
      }
    }

    setView('list');
    setActiveNoteId(null);
  };

  // Lock single note session
  const handleLockSessionNote = async (noteId: string) => {
    const current = notesRef.current.find((n) => n.id === noteId);
    const session = unlockedSessionRef.current[noteId];
    const title = (session?.decryptedTitle ?? current?.title ?? '').trim();
    const content = (session?.decryptedContent ?? current?.content ?? '').trim();
    const images = session?.decryptedImages ?? current?.images ?? [];
    const attachments = session?.decryptedAttachments ?? current?.attachments ?? [];

    const isEmpty = !title && !content && images.length === 0 && attachments.length === 0;

    if (isEmpty) {
      if (pendingEncryptionTimersRef.current[noteId]) {
        clearTimeout(pendingEncryptionTimersRef.current[noteId]);
        delete pendingEncryptionTimersRef.current[noteId];
      }
      setNotes((prevNotes) => {
        const next = prevNotes.filter((n) => n.id !== noteId);
        notesRef.current = next;
        saveNotes(next);
        return next;
      });
    } else if (current?.isEncrypted) {
      await flushPendingEncryption(noteId);
    }

    setUnlockedSession((prev) => {
      const copy = { ...prev };
      delete copy[noteId];
      unlockedSessionRef.current = copy;
      return copy;
    });

    if (activeNoteId === noteId) {
      setView('list');
      setActiveNoteId(null);
    }
  };

  // Update note content
  const handleUpdateNote = (
    updatedNote: Note,
    plaintextContent?: string,
    plaintextImages?: NoteImage[],
    plaintextAttachments?: NoteAttachment[]
  ) => {
    if (updatedNote.isEncrypted) {
      const existingSession = unlockedSessionRef.current[updatedNote.id];
      const secret = existingSession?.secret;

      const nextTitle = updatedNote.title;
      const nextContent =
        plaintextContent !== undefined
          ? plaintextContent
          : (existingSession?.decryptedContent ?? '');
      const nextImages =
        plaintextImages !== undefined
          ? plaintextImages
          : (existingSession?.decryptedImages ?? []);
      const nextAttachments =
        plaintextAttachments !== undefined
          ? plaintextAttachments
          : (existingSession?.decryptedAttachments ?? []);

      // 1. Immediately update in-memory session so editor UI is completely reactive
      const updatedSessionItem = {
        secret: secret || '',
        decryptedTitle: nextTitle,
        decryptedContent: nextContent,
        decryptedImages: nextImages,
        decryptedAttachments: nextAttachments,
        unlockedAt: existingSession?.unlockedAt || Date.now(),
      };

      unlockedSessionRef.current = {
        ...unlockedSessionRef.current,
        [updatedNote.id]: updatedSessionItem,
      };
      setUnlockedSession(unlockedSessionRef.current);

      // 2. Determine masked vs unmasked title for storage
      const targetNote = notesRef.current.find((n) => n.id === updatedNote.id);
      const isMasked = targetNote?.encryption?.maskTitle ?? updatedNote.encryption?.maskTitle;
      const displayedTitle = isMasked
        ? (targetNote?.encryption?.maskedTitle || updatedNote.encryption?.maskedTitle || 'Locked Note')
        : nextTitle;

      // Update unencrypted note metadata in state
      setNotes((prevNotes) => {
        const next = prevNotes.map((n) => {
          if (n.id !== updatedNote.id) return n;
          return {
            ...n,
            title: displayedTitle,
            category: updatedNote.category,
            isPinned: updatedNote.isPinned,
            updatedAt: Date.now(),
          };
        });
        notesRef.current = next;
        saveNotes(next);
        return next;
      });

      // 3. Re-encrypt payload to storage if secret is available
      if (secret) {
        const payload = {
          title: nextTitle,
          content: nextContent,
          images: nextImages,
          attachments: nextAttachments,
        };
        const hint = targetNote?.encryption?.data.hint || updatedNote.encryption?.data.hint;
        const meta = {
          category: updatedNote.category,
          isPinned: updatedNote.isPinned,
          title: displayedTitle,
        };

        const imagesOrAttachmentsChanged =
          plaintextImages !== undefined || plaintextAttachments !== undefined;

        if (pendingEncryptionTimersRef.current[updatedNote.id]) {
          clearTimeout(pendingEncryptionTimersRef.current[updatedNote.id]);
          delete pendingEncryptionTimersRef.current[updatedNote.id];
        }

        if (imagesOrAttachmentsChanged) {
          // Photo or attachment added/removed: encrypt and persist to storage immediately!
          persistEncryptedNoteChanges(updatedNote.id, payload, secret, hint, meta);
        } else {
          // Text typing: debounce to maintain fast typing responsiveness
          pendingEncryptionTimersRef.current[updatedNote.id] = setTimeout(() => {
            delete pendingEncryptionTimersRef.current[updatedNote.id];
            persistEncryptedNoteChanges(updatedNote.id, payload, secret, hint, meta);
          }, 350);
        }
      }
    } else {
      // Unencrypted note: normal flow
      setNotes((prevNotes) => {
        const next = prevNotes.map((n) =>
          n.id === updatedNote.id ? updatedNote : n
        );
        notesRef.current = next;
        saveNotes(next);
        return next;
      });
    }
  };

  // Actual note deletion implementation
  const performDeleteNote = (noteId: string) => {
    if (pendingEncryptionTimersRef.current[noteId]) {
      clearTimeout(pendingEncryptionTimersRef.current[noteId]);
      delete pendingEncryptionTimersRef.current[noteId];
    }
    setNotes((prevNotes) => {
      const next = prevNotes.filter((n) => n.id !== noteId);
      notesRef.current = next;
      saveNotes(next);
      return next;
    });
    handleLockSessionNote(noteId);
    syncBiometricUnlinkNotes([noteId]);
  };

  // Bulk delete execution
  const performBulkDelete = (noteIds: string[]) => {
    const idSet = new Set(noteIds);
    noteIds.forEach((id) => {
      if (pendingEncryptionTimersRef.current[id]) {
        clearTimeout(pendingEncryptionTimersRef.current[id]);
        delete pendingEncryptionTimersRef.current[id];
      }
    });
    setNotes((prevNotes) => {
      const next = prevNotes.filter((n) => !idSet.has(n.id));
      notesRef.current = next;
      saveNotes(next);
      return next;
    });
    noteIds.forEach((id) => handleLockSessionNote(id));
    syncBiometricUnlinkNotes(noteIds);
  };

  // Request to delete a note from OUTSIDE the note (e.g. list view card)
  // If note is encrypted: MUST ask for passcode / pattern / PIN or security question
  // If unencrypted: asks standard confirmation
  const handleRequestDeleteFromOutside = (noteId: string) => {
    const targetNote = notesRef.current.find((n) => n.id === noteId);
    if (!targetNote) return;

    if (targetNote.isEncrypted) {
      setEncryptedDeleteTargetNote(targetNote);
    } else {
      setConfirmDeleteOutsideTargetNote(targetNote);
    }
  };

  // Handler when encrypted delete verification succeeds
  const handleEncryptedDeleteSuccess = (deletedNoteId: string) => {
    performDeleteNote(deletedNoteId);

    if (pendingBulkDeleteQueue) {
      const nextRemaining = pendingBulkDeleteQueue.remainingEncrypted.filter(
        (n) => n.id !== deletedNoteId
      );

      if (nextRemaining.length > 0) {
        setPendingBulkDeleteQueue({
          ...pendingBulkDeleteQueue,
          remainingEncrypted: nextRemaining,
        });
        setEncryptedDeleteTargetNote(nextRemaining[0]);
      } else {
        if (pendingBulkDeleteQueue.unencryptedIds.length > 0) {
          performBulkDelete(pendingBulkDeleteQueue.unencryptedIds);
        }
        setPendingBulkDeleteQueue(null);
        setEncryptedDeleteTargetNote(null);
      }
    } else {
      setEncryptedDeleteTargetNote(null);
    }
  };

  const handleEncryptedDeleteClose = () => {
    setEncryptedDeleteTargetNote(null);
    setPendingBulkDeleteQueue(null);
  };

  // Bulk delete notes from multi-select
  // If any selected notes are encrypted, require password authentication for each encrypted note
  const handleDeleteMultipleNotes = (noteIds: string[]) => {
    if (noteIds.length === 0) return;
    const encryptedNotes = notesRef.current.filter((n) => noteIds.includes(n.id) && n.isEncrypted);
    const unencryptedIds = noteIds.filter((id) => !encryptedNotes.some((en) => en.id === id));

    if (encryptedNotes.length === 0) {
      performBulkDelete(noteIds);
    } else {
      setPendingBulkDeleteQueue({
        unencryptedIds,
        remainingEncrypted: encryptedNotes,
      });
      setEncryptedDeleteTargetNote(encryptedNotes[0]);
    }
  };

  // Apply Encryption to a single note
  const handleEncryptNote = async (
    noteId: string,
    lockType: LockType,
    secret: string,
    maskTitle: boolean,
    maskedTitle?: string,
    hint?: string,
    securityQuestion?: { question: string; answer: string; saveAsDefault?: boolean }
  ) => {
    const targetNote = notesRef.current.find((n) => n.id === noteId);
    if (!targetNote) return;

    let currentTitle = targetNote.title;
    let currentContent = targetNote.content;
    let currentImages = targetNote.images || [];
    let currentAttachments = targetNote.attachments || [];

    const activeSession = unlockedSessionRef.current[noteId];
    if (activeSession) {
      currentTitle = activeSession.decryptedTitle;
      currentContent = activeSession.decryptedContent;
      currentImages = activeSession.decryptedImages || currentImages;
      currentAttachments = activeSession.decryptedAttachments || currentAttachments;
    }

    // Encrypt payload with on-device AES-256-GCM
    const encryptedPayload = await encryptNoteData(
      {
        title: currentTitle,
        content: currentContent,
        images: currentImages,
        attachments: currentAttachments,
      },
      secret,
      hint,
      securityQuestion
        ? { question: securityQuestion.question, answer: securityQuestion.answer }
        : undefined
    );

    const updatedNote: Note = {
      ...targetNote,
      title: maskTitle ? maskedTitle || 'Locked Note' : currentTitle,
      isEncrypted: true,
      content: '', // Clear plaintext
      images: [], // Clear plaintext images for privacy
      attachments: [], // Clear plaintext attachments for privacy
      encryption: {
        lockType,
        data: encryptedPayload,
        maskTitle,
        maskedTitle: maskedTitle || 'Locked Note',
      },
      updatedAt: Date.now(),
    };

    // Store decrypted in active session while editing
    setUnlockedSession((prev) => {
      const next = {
        ...prev,
        [noteId]: {
          secret,
          decryptedTitle: currentTitle,
          decryptedContent: currentContent,
          decryptedImages: currentImages,
          decryptedAttachments: currentAttachments,
          unlockedAt: Date.now(),
        },
      };
      unlockedSessionRef.current = next;
      return next;
    });

    setNotes((prev) => {
      const next = prev.map((n) => (n.id === noteId ? updatedNote : n));
      notesRef.current = next;
      saveNotes(next);
      return next;
    });

    if (securityQuestion?.saveAsDefault) {
      handleSaveDefaultLock({
        lockType,
        secret,
        hint,
        securityQuestion: {
          question: securityQuestion.question,
          answer: securityQuestion.answer,
        },
      });
    }

    if (settingsRef.current.biometric?.enabled) {
      void syncBiometricSealNote(noteId, secret);
    }
  };

  // Bulk encrypt notes from multi-select
  const handleEncryptMultipleNotes = async (
    noteIds: string[],
    lockType: LockType,
    secret: string,
    maskTitle: boolean,
    maskedTitle?: string,
    hint?: string,
    securityQuestion?: { question: string; answer: string; saveAsDefault?: boolean }
  ) => {
    const idSet = new Set(noteIds);
    const updatedNotes: Note[] = [];

    for (const note of notes) {
      if (!idSet.has(note.id)) {
        updatedNotes.push(note);
        continue;
      }

      let title = note.title;
      let content = note.content;
      let images = note.images || [];
      let attachments = note.attachments || [];

      if (unlockedSession[note.id]) {
        title = unlockedSession[note.id].decryptedTitle;
        content = unlockedSession[note.id].decryptedContent;
        images = unlockedSession[note.id].decryptedImages || images;
        attachments = unlockedSession[note.id].decryptedAttachments || attachments;
      } else if (note.isEncrypted) {
        // Already encrypted and locked in memory; preserve existing encrypted payload
        updatedNotes.push(note);
        continue;
      }

      const encryptedPayload = await encryptNoteData(
        { title, content, images, attachments },
        secret,
        hint,
        securityQuestion
          ? { question: securityQuestion.question, answer: securityQuestion.answer }
          : undefined
      );

      const encryptedNote: Note = {
        ...note,
        isEncrypted: true,
        content: '',
        images: [],
        attachments: [],
        encryption: {
          lockType,
          data: encryptedPayload,
          maskTitle,
          maskedTitle: maskedTitle || 'Locked Note',
        },
        updatedAt: Date.now(),
      };

      updatedNotes.push(encryptedNote);
    }

    setNotes(updatedNotes);
    saveNotes(updatedNotes);

    // Evict encrypted notes from active unlocked memory session
    setUnlockedSession((prev) => {
      const next = { ...prev };
      noteIds.forEach((id) => delete next[id]);
      return next;
    });

    if (securityQuestion?.saveAsDefault) {
      handleSaveDefaultLock({
        lockType,
        secret,
        hint,
        securityQuestion: {
          question: securityQuestion.question,
          answer: securityQuestion.answer,
        },
      });
    }

    if (settingsRef.current.biometric?.enabled) {
      let currentBio = settingsRef.current.biometric;
      for (const note of updatedNotes) {
        if (idSet.has(note.id) && note.isEncrypted && !unlockedSession[note.id] && notes.find((n) => n.id === note.id)?.isEncrypted) {
          continue;
        }
        if (idSet.has(note.id) && note.isEncrypted) {
          try {
            currentBio = await sealNoteSecretForBiometric(currentBio, note.id, secret);
          } catch {
            // Non-fatal
          }
        }
      }
      handleUpdateBiometric(currentBio);
    }
  };

  // Remove Lock from note (permanently decrypt)
  const handleRemoveLock = async (noteId: string) => {
    if (pendingEncryptionTimersRef.current[noteId]) {
      clearTimeout(pendingEncryptionTimersRef.current[noteId]);
      delete pendingEncryptionTimersRef.current[noteId];
    }

    const targetNote = notesRef.current.find((n) => n.id === noteId);
    if (!targetNote) return;

    const session = unlockedSessionRef.current[noteId] || unlockedSession[noteId];
    if (!session) return;

    const unencryptedNote: Note = {
      ...targetNote,
      title: session.decryptedTitle,
      content: session.decryptedContent,
      images: session.decryptedImages || [],
      attachments: session.decryptedAttachments || [],
      isEncrypted: false,
      encryption: undefined,
      updatedAt: Date.now(),
    };

    await handleLockSessionNote(noteId);

    setNotes((prev) => {
      const next = prev.map((n) => (n.id === noteId ? unencryptedNote : n));
      notesRef.current = next;
      saveNotes(next);
      return next;
    });
    syncBiometricUnlinkNotes([noteId]);
  };

  const handleUpdateSettings = (newSettings: SecuritySettings) => {
    setSettings(newSettings);
    settingsRef.current = newSettings;
    saveSettings(newSettings);
  };

  const handleSaveDefaultLock = (config: DefaultLockConfig) => {
    setSettings((prev) => {
      const updatedSettings: SecuritySettings = {
        ...prev,
        defaultLock: config,
      };
      settingsRef.current = updatedSettings;
      saveSettings(updatedSettings);
      return updatedSettings;
    });

    if (settingsRef.current.biometric?.enabled) {
      void sealDefaultSecretForBiometric(settingsRef.current.biometric, config.secret)
        .then((updatedBio) => handleUpdateBiometric(updatedBio))
        .catch(() => {
          // Non-fatal
        });
    }
  };

  const handleImportNotes = (imported: Note[]) => {
    setNotes(imported);
    saveNotes(imported);
    lockAllSession();
  };

  const activeNote = notes.find((n) => n.id === activeNoteId);
  const activeSessionData = activeNoteId ? unlockedSession[activeNoteId] : undefined;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-950 text-stone-400">
        <div className="w-6 h-6 border-2 border-stone-600 border-t-amber-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col">
      {/* Clean responsive container */}
      <div
        id="app-main-container"
        className={`w-full mx-auto flex-1 flex flex-col sm:border-x sm:border-stone-850 transition-all duration-150 ${
          view === 'editor' ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        {view === 'list' && (
          <NotesList
            notes={notes}
            unlockedSession={unlockedSession}
            defaultLock={settings.defaultLock}
            biometric={settings.biometric}
            onSelectNote={handleSelectNote}
            onCreateNewNote={handleCreateNewNote}
            onLockAllSession={lockAllSession}
            onOpenPrivacySettings={() => setIsPrivacySettingsOpen(true)}
            onDeleteMultipleNotes={handleDeleteMultipleNotes}
            onLockMultipleNotes={(ids) => setBatchLockTargetIds(ids)}
            onDeleteNote={handleRequestDeleteFromOutside}
          />
        )}

        {view === 'editor' && activeNote && (
          <NoteEditor
            note={activeNote}
            initialPlaintext={
              activeSessionData
                ? {
                    title: activeSessionData.decryptedTitle,
                    content: activeSessionData.decryptedContent,
                    images: activeSessionData.decryptedImages,
                    attachments: activeSessionData.decryptedAttachments,
                  }
                : undefined
            }
            sessionSecret={activeSessionData?.secret}
            defaultLock={settings.defaultLock}
            defaultSecurityQuestion={settings.defaultSecurityQuestion}
            onBack={handleBackToList}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={performDeleteNote}
            onEncryptNote={handleEncryptNote}
            onRemoveLock={handleRemoveLock}
            onLockSessionNote={handleLockSessionNote}
            onSaveDefaultLock={handleSaveDefaultLock}
          />
        )}
      </div>

      {/* Unlock Passcode Modal */}
      {unlockTargetNote && (
        <UnlockModal
          note={unlockTargetNote}
          isOpen={Boolean(unlockTargetNote)}
          biometric={settings.biometric}
          onUpdateBiometric={handleUpdateBiometric}
          onOpenBiometricSettings={() => {
            setUnlockTargetNote(null);
            setIsPrivacySettingsOpen(true);
          }}
          onClose={() => setUnlockTargetNote(null)}
          onUnlockSuccess={handleUnlockSuccess}
        />
      )}

      {/* Bulk Lock Modal for Multi-Selected Notes */}
      {batchLockTargetIds && batchLockTargetIds.length > 0 && (
        <LockModal
          isOpen={Boolean(batchLockTargetIds)}
          targetNoteCount={batchLockTargetIds.length}
          defaultLock={settings.defaultLock}
          defaultSecurityQuestion={settings.defaultSecurityQuestion}
          onClose={() => setBatchLockTargetIds(null)}
          onApplyLock={async (lockType, secret, maskTitle, maskedTitle, hint, saveAsDefault, securityQuestion) => {
            await handleEncryptMultipleNotes(
              batchLockTargetIds,
              lockType,
              secret,
              maskTitle,
              maskedTitle,
              hint,
              securityQuestion
            );
            if (saveAsDefault) {
              handleSaveDefaultLock({
                lockType,
                secret,
                hint,
                securityQuestion: securityQuestion
                  ? { question: securityQuestion.question, answer: securityQuestion.answer }
                  : undefined,
              });
            }
            setBatchLockTargetIds(null);
          }}
          onSaveDefaultLock={handleSaveDefaultLock}
        />
      )}

      {/* Verify password before deleting encrypted note from outside */}
      {encryptedDeleteTargetNote && (
        <EncryptedDeleteModal
          note={encryptedDeleteTargetNote}
          isOpen={Boolean(encryptedDeleteTargetNote)}
          biometric={settings.biometric}
          onUpdateBiometric={handleUpdateBiometric}
          onClose={handleEncryptedDeleteClose}
          onConfirmDelete={handleEncryptedDeleteSuccess}
        />
      )}

      {/* Confirmation modal for deleting unencrypted note from outside */}
      {confirmDeleteOutsideTargetNote && (
        <ConfirmDeleteModal
          isOpen={Boolean(confirmDeleteOutsideTargetNote)}
          title="Delete Note"
          message={`Are you sure you want to delete "${confirmDeleteOutsideTargetNote.title || 'Untitled Note'}"? This action cannot be undone.`}
          onCancel={() => setConfirmDeleteOutsideTargetNote(null)}
          onConfirm={() => {
            const id = confirmDeleteOutsideTargetNote.id;
            setConfirmDeleteOutsideTargetNote(null);
            performDeleteNote(id);
          }}
        />
      )}

      {/* Privacy & Security Settings Modal */}
      <PrivacySettingsModal
        isOpen={isPrivacySettingsOpen}
        onClose={() => setIsPrivacySettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onToggleTheme={handleToggleTheme}
        notes={notes}
        onImportNotes={handleImportNotes}
        onLockAllSession={lockAllSession}
      />

      {/* Offline status indicator */}
      <OfflineIndicator />
    </div>
  );
}
