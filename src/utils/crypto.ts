import { EncryptedPayload, NoteImage, NoteAttachment, SecurityQuestionData } from '../types';

export const PRESET_SECURITY_QUESTIONS = [
  'What was the name of your first pet?',
  'What is your mother’s maiden name?',
  'What was the name of your elementary school?',
  'In what city were you born?',
  'What was the make and model of your first car?',
  'What is your favorite book or movie?',
];

/**
 * Native Web Crypto API implementation for AES-GCM (256-bit)
 * with PBKDF2 (SHA-256, 100,000 iterations) key derivation.
 * 100% on-device, zero network transmission.
 */

// Convert ArrayBuffer to Base64
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Convert Base64 to ArrayBuffer
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// Derive AES-GCM CryptoKey from string secret using PBKDF2
async function deriveKey(secret: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const secretKeyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    secretKeyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export interface NotePayloadToEncrypt {
  title: string;
  content: string;
  images?: NoteImage[];
  attachments?: NoteAttachment[];
}

/**
 * Encrypts a note secret (password/PIN/pattern) with a security question answer
 * using AES-256-GCM and PBKDF2. Normalized case-insensitively.
 */
export async function encryptSecretWithSecurityQuestion(
  secret: string,
  question: string,
  answer: string
): Promise<SecurityQuestionData> {
  const normalizedAnswer = answer.trim().toLowerCase();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const key = await deriveKey(normalizedAnswer, salt);
  const encoder = new TextEncoder();
  const secretBytes = encoder.encode(secret);

  const encryptedSecretBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
    },
    key,
    secretBytes
  );

  return {
    question: question.trim(),
    salt: arrayBufferToBase64(salt.buffer),
    iv: arrayBufferToBase64(iv.buffer),
    encryptedSecret: arrayBufferToBase64(encryptedSecretBuffer),
  };
}

/**
 * Recovers the note secret by answering the security question.
 * Throws an Error if the answer is incorrect.
 */
export async function recoverSecretWithSecurityQuestion(
  data: SecurityQuestionData,
  answer: string
): Promise<string> {
  try {
    const normalizedAnswer = answer.trim().toLowerCase();
    const saltBytes = new Uint8Array(base64ToArrayBuffer(data.salt));
    const ivBytes = new Uint8Array(base64ToArrayBuffer(data.iv));
    const encryptedSecretBuffer = base64ToArrayBuffer(data.encryptedSecret);

    const key = await deriveKey(normalizedAnswer, saltBytes);
    const decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivBytes,
      },
      key,
      encryptedSecretBuffer
    );

    const decoder = new TextDecoder();
    return decoder.decode(decryptedBuffer);
  } catch {
    throw new Error('Incorrect answer. Please try again.');
  }
}

/**
 * Encrypts a note (title and content) using AES-256-GCM.
 */
export async function encryptNoteData(
  payload: NotePayloadToEncrypt,
  secret: string,
  hint?: string,
  securityQuestion?: { question: string; answer: string }
): Promise<EncryptedPayload> {
  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(JSON.stringify(payload));

  // Generate 16 bytes salt for PBKDF2
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  // Generate 12 bytes IV for AES-GCM
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const key = await deriveKey(secret, salt);

  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
    },
    key,
    plaintextBytes
  );

  let sqData: SecurityQuestionData | undefined = undefined;
  if (
    securityQuestion &&
    securityQuestion.question.trim() &&
    securityQuestion.answer.trim()
  ) {
    sqData = await encryptSecretWithSecurityQuestion(
      secret,
      securityQuestion.question,
      securityQuestion.answer
    );
  }

  return {
    ciphertext: arrayBufferToBase64(ciphertextBuffer),
    iv: arrayBufferToBase64(iv.buffer),
    salt: arrayBufferToBase64(salt.buffer),
    hint: hint?.trim() || undefined,
    securityQuestion: sqData,
  };
}

/**
 * Decrypts an encrypted note payload using the provided secret.
 * Throws an Error if the password/PIN/pattern is incorrect.
 */
export async function decryptNoteData(
  encrypted: EncryptedPayload,
  secret: string
): Promise<NotePayloadToEncrypt> {
  try {
    const saltBytes = new Uint8Array(base64ToArrayBuffer(encrypted.salt));
    const ivBytes = new Uint8Array(base64ToArrayBuffer(encrypted.iv));
    const ciphertextBuffer = base64ToArrayBuffer(encrypted.ciphertext);

    const key = await deriveKey(secret, saltBytes);

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivBytes,
      },
      key,
      ciphertextBuffer
    );

    const decoder = new TextDecoder();
    const jsonStr = decoder.decode(decryptedBuffer);
    const parsed = JSON.parse(jsonStr) as NotePayloadToEncrypt;
    return parsed;
  } catch {
    throw new Error('Incorrect credentials. Unable to decrypt note.');
  }
}

/**
 * Helper to normalize pattern coordinates into a deterministic secret string.
 * Example: [0, 1, 2, 4] -> "PAT_0_1_2_4"
 */
export function formatPatternSecret(pattern: number[]): string {
  return `PATTERN:${pattern.join('-')}`;
}

/**
 * Trigger light haptic vibration if supported on mobile device
 */
export function triggerHaptic(type: 'light' | 'medium' | 'success' | 'error' = 'light') {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (type === 'light') {
        navigator.vibrate(12);
      } else if (type === 'medium') {
        navigator.vibrate(25);
      } else if (type === 'success') {
        navigator.vibrate([20, 40, 20]);
      } else if (type === 'error') {
        navigator.vibrate([40, 60, 40]);
      }
    } catch {
      // Ignored if restricted
    }
  }
}
