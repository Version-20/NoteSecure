import { Note, SecuritySettings } from '../types';
import { encryptNoteData } from './crypto';

const NOTES_STORAGE_KEY = 'secure_notes_app_data_v1';
const SETTINGS_STORAGE_KEY = 'secure_notes_settings_v1';

export const DEFAULT_SETTINGS: SecuritySettings = {
  autoLockMinutes: 5,
  lockOnVisibilityHidden: true,
  blurLockedNotes: false,
  hapticFeedback: true,
  darkMode: true, // Default to true as requested!
  defaultLock: {
    lockType: 'pin',
    secret: '1234',
    hint: 'Default PIN is 1234',
  },
};

export async function getInitialNotes(): Promise<Note[]> {
  const stored = localStorage.getItem(NOTES_STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Note[];
      return parsed
        .filter((n) => {
          if (n.isEncrypted) return Boolean(n.encryption?.data?.ciphertext);
          const hasTitle = Boolean(n.title && n.title.trim().length > 0);
          const hasContent = Boolean(n.content && n.content.trim().length > 0);
          const hasImages = Boolean(n.images && n.images.length > 0);
          const hasAttachments = Boolean(n.attachments && n.attachments.length > 0);
          return hasTitle || hasContent || hasImages || hasAttachments;
        })
        .map((n) => (n.isEncrypted ? { ...n, content: '', images: [], attachments: [] } : n));
    } catch {
      console.error('Failed to parse stored notes');
    }
  }

  // Generate initial sample notes with one real encrypted note (PIN: 1234)
  const sampleEncryptedPayload = await encryptNoteData(
    {
      title: 'Private Recovery Keys & Vault',
      content: 'Master Recovery Words:\nvibrant harbor gentle echo bronze silver beacon quiet horizon\n\nPhysical safe combination: 48-12-89\nEmergency contact: +1 (555) 019-2834',
    },
    '1234',
    'Default sample PIN is 1234'
  );

  const initialNotes: Note[] = [
    {
      id: 'note-sample-encrypted',
      title: 'Private Recovery Keys & Vault',
      content: '', // Empty in local storage because it is encrypted!
      isEncrypted: true,
      encryption: {
        lockType: 'pin',
        data: sampleEncryptedPayload,
        maskTitle: false,
        maskedTitle: 'Confidential Note',
      },
      category: 'Private',
      color: 'amber',
      isPinned: true,
      createdAt: Date.now() - 1000 * 60 * 60 * 2,
      updatedAt: Date.now() - 1000 * 60 * 30,
    },
    {
      id: 'note-sample-regular-1',
      title: 'Weekly Grocery & Essentials',
      content: '• Organic rolled oats and almond milk\n• Avocados, limes & cherry tomatoes\n• Single origin espresso beans\n• Fresh rosemary & Greek olive oil\n\nVisit Saturday morning farmers market at 9 AM.',
      isEncrypted: false,
      category: 'Personal',
      color: 'emerald',
      isPinned: false,
      createdAt: Date.now() - 1000 * 60 * 60 * 12,
      updatedAt: Date.now() - 1000 * 60 * 60 * 3,
    },
    {
      id: 'note-sample-regular-2',
      title: 'Project Roadmap & Ideas',
      content: 'Key deliverables for Mobile UX:\n1. Zero-telemetry on-device architecture\n2. Flexible lock types: PIN, Password, & tactile Pattern\n3. High-contrast cards with quick search\n4. Automatic session memory eviction on inactivity',
      isEncrypted: false,
      category: 'Work',
      color: 'blue',
      isPinned: false,
      createdAt: Date.now() - 1000 * 60 * 60 * 24,
      updatedAt: Date.now() - 1000 * 60 * 60 * 8,
    },
  ];

  saveNotes(initialNotes);
  return initialNotes;
}

export function saveNotes(notes: Note[]): void {
  // Ensure that any note marked as isEncrypted has its plain content cleared from disk storage,
  // and do not persist empty notes that contain neither title nor content nor attachments.
  const sanitized = notes
    .filter((n) => {
      if (n.isEncrypted) {
        return Boolean(n.encryption?.data?.ciphertext);
      }
      const hasTitle = Boolean(n.title && n.title.trim().length > 0);
      const hasContent = Boolean(n.content && n.content.trim().length > 0);
      const hasImages = Boolean(n.images && n.images.length > 0);
      const hasAttachments = Boolean(n.attachments && n.attachments.length > 0);
      return hasTitle || hasContent || hasImages || hasAttachments;
    })
    .map((n) => {
      if (n.isEncrypted) {
        return {
          ...n,
          content: '', // Never persist decrypted plaintext to disk storage
          images: [],  // Never persist unencrypted images to disk storage
          attachments: [], // Never persist unencrypted attachments to disk storage
        };
      }
      return n;
    });
  localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(sanitized));
}

export function getSettings(): SecuritySettings {
  const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        darkMode: parsed.darkMode !== undefined ? Boolean(parsed.darkMode) : true,
      };
    } catch {
      // return default
    }
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: SecuritySettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}
