export type LockType = 'pin' | 'password' | 'pattern';

export interface SecurityQuestionData {
  question: string;
  salt: string;            // Base64 encoded salt for PBKDF2 with answer
  iv: string;              // Base64 encoded 12-byte initialization vector
  encryptedSecret: string; // Base64 encoded AES-GCM ciphertext of the lock secret
}

export interface EncryptedPayload {
  ciphertext: string; // Base64 encoded AES-GCM ciphertext (includes tag)
  iv: string;         // Base64 encoded 12-byte initialization vector
  salt: string;       // Base64 encoded salt for PBKDF2
  hint?: string;      // Optional user hint
  securityQuestion?: SecurityQuestionData; // Optional security question for forgotten passcode recovery
}

export interface NoteEncryption {
  lockType: LockType;
  data: EncryptedPayload;
  maskTitle: boolean;     // If true, title is replaced with placeholder in list
  maskedTitle?: string;   // Optional custom masked title, defaults to "Encrypted Note"
}

export interface NoteImage {
  id: string;
  dataUrl: string;
  name?: string;
  size?: number;
  createdAt: number;
}

export type AttachmentCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'doc'
  | 'ppt'
  | 'text'
  | 'other';

export interface NoteAttachment {
  id: string;
  name: string;
  type: AttachmentCategory;
  mimeType: string;
  size: number;
  dataUrl: string;
  createdAt: number;
}

export interface Note {
  id: string;
  title: string;          // If masked, real title is encrypted inside payload
  content: string;        // Plaintext when unencrypted. When encrypted and locked, empty or stripped.
  images?: NoteImage[];   // Plaintext images when unencrypted. Stripped when encrypted and locked.
  attachments?: NoteAttachment[]; // Plaintext attachments (video, doc, ppt, pdf) when unencrypted.
  isEncrypted: boolean;
  encryption?: NoteEncryption;
  category: 'Personal' | 'Work' | 'Private' | 'Ideas' | 'General';
  color: string;
  isPinned: boolean;
  fontFamily?: 'sans' | 'serif' | 'mono';
  fontSize?: 'sm' | 'base' | 'lg';
  createdAt: number;
  updatedAt: number;
}

export interface UnlockedSession {
  [noteId: string]: {
    secret: string;
    decryptedContent: string;
    decryptedTitle: string;
    decryptedImages?: NoteImage[];
    decryptedAttachments?: NoteAttachment[];
    unlockedAt: number;
  };
}

export interface DefaultSecurityQuestion {
  question: string;
  answer: string;
}

export interface DefaultLockConfig {
  lockType: LockType;
  secret: string;
  hint?: string;
  securityQuestion?: DefaultSecurityQuestion;
}

export interface BiometricSettings {
  enabled: boolean;
  credentialId: string;         // Base64URL WebAuthn credential ID
  publicKeySpki?: string;       // Base64 SPKI public key for assertion verification
  publicKeyAlg?: number;        // COSE algorithm (-7 ES256, -257 RS256)
  rpId: string;                 // RP ID used at registration
  mode: 'prf' | 'idb';          // Hardware PRF key derivation or non-extractable IndexedDB key
  prfSalt: string;              // Base64URL 32-byte salt for PRF eval
  wrapPublicKeySpki: string;    // Base64 RSA-OAEP public key for zero-prompt sealing of note secrets
  autoPrompt: boolean;          // Automatically prompt fingerprint when opening a locked note
  linkedNoteIds: string[];      // Non-sensitive list of note IDs sealed for fingerprint unlock
  hasDefaultSecret: boolean;    // Whether the default lock secret is sealed for quick unlock
  enrolledAt: number;
}

export interface SecuritySettings {
  autoLockMinutes: number; // 0 = immediately upon leaving, 1, 5, 15, or -1 (never)
  lockOnVisibilityHidden: boolean; // Auto-lock when user switches tabs/apps
  blurLockedNotes: boolean;
  hapticFeedback: boolean;
  darkMode: boolean; // true = dark mode (default), false = light mode
  defaultLock?: DefaultLockConfig;
  defaultSecurityQuestion?: DefaultSecurityQuestion;
  biometric?: BiometricSettings;
}
