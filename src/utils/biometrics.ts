import { BiometricSettings } from '../types';

const BIOMETRIC_VAULT_KEY = 'secure_notes_biometric_vault_v1';
const BIOMETRIC_PENDING_KEY = 'secure_notes_biometric_pending_v1';
const IDB_NAME = 'secure_notes_biometric_keystore_v1';
const IDB_STORE = 'keys';
const IDB_KEY_ID = 'vault-wrap-key';
const DEFAULT_SECRET_SLOT = '__default__';

export interface BiometricSupportStatus {
  supported: boolean;
  isSecureContext: boolean;
  inIframe: boolean;
  reason?: string;
}

interface BiometricVaultEnvelope {
  mode: 'prf' | 'idb';
  iv: string;         // Base64 12-byte IV
  ciphertext: string; // Base64 AES-GCM ciphertext
}

interface BiometricVaultData {
  notes: Record<string, string>;
  defaultSecret?: string;
  wrapPrivateKeyJwk: JsonWebKey;
}

interface PendingSealedState {
  sealed: Record<string, string>; // noteId or '__default__' -> Base64 RSA-OAEP ciphertext
  unlinks: string[];              // noteIds to remove on next verified unlock
}

// ---------- Encoding Helpers ----------

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  return bufferToBase64(buffer)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padLen = (4 - (b64url.length % 4)) % 4;
  const base64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return base64ToBytes(base64);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

// Convert DER-encoded ECDSA signature to fixed-width raw IEEE P1363 (r || s)
function derToP1363(der: Uint8Array, componentSize = 32): Uint8Array {
  let offset = 0;
  if (der[offset++] !== 0x30) {
    throw new Error('Invalid DER signature header');
  }

  let seqLen = der[offset++];
  if (seqLen & 0x80) {
    const lenBytes = seqLen & 0x7f;
    offset += lenBytes;
  }

  const readInt = (): Uint8Array => {
    if (der[offset++] !== 0x02) {
      throw new Error('Invalid DER integer tag');
    }
    const len = der[offset++];
    let slice = der.subarray(offset, offset + len);
    offset += len;
    // Strip leading zero padding byte(s)
    while (slice.length > componentSize && slice[0] === 0x00) {
      slice = slice.subarray(1);
    }
    const out = new Uint8Array(componentSize);
    out.set(slice, componentSize - slice.length);
    return out;
  };

  const r = readInt();
  const s = readInt();
  const result = new Uint8Array(componentSize * 2);
  result.set(r, 0);
  result.set(s, componentSize);
  return result;
}

// ---------- IndexedDB Keystore (for non-PRF authenticators) ----------

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Unable to open secure keystore'));
  });
}

async function storeIdbWrapKey(key: CryptoKey): Promise<void> {
  const db = await openKeystoreDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(key, IDB_KEY_ID);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to store biometric key'));
    };
  });
}

async function loadIdbWrapKey(): Promise<CryptoKey | null> {
  const db = await openKeystoreDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(IDB_KEY_ID);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as CryptoKey) || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to load biometric key'));
    };
  });
}

async function deleteIdbWrapKey(): Promise<void> {
  try {
    const db = await openKeystoreDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY_ID);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

// ---------- Crypto Helpers ----------

async function deriveKeyFromPrf(prfOutput: ArrayBuffer, saltBytes: Uint8Array): Promise<CryptoKey> {
  const ikm = await window.crypto.subtle.importKey(
    'raw',
    prfOutput,
    'HKDF',
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(saltBytes),
      info: new TextEncoder().encode('secure-notes-biometric-vault-v1'),
    },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptVaultData(
  vault: BiometricVaultData,
  key: CryptoKey,
  mode: 'prf' | 'idb'
): Promise<void> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(vault));
  const ciphertext = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    plaintext
  );
  const envelope: BiometricVaultEnvelope = {
    mode,
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(ciphertext),
  };
  localStorage.setItem(BIOMETRIC_VAULT_KEY, JSON.stringify(envelope));
}

async function decryptVaultData(key: CryptoKey): Promise<BiometricVaultData> {
  const raw = localStorage.getItem(BIOMETRIC_VAULT_KEY);
  if (!raw) {
    throw new Error('Biometric vault data is missing. Please set up fingerprint unlock again.');
  }
  const envelope = JSON.parse(raw) as BiometricVaultEnvelope;
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as BiometricVaultData;
}

function loadPendingState(): PendingSealedState {
  try {
    const raw = localStorage.getItem(BIOMETRIC_PENDING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PendingSealedState>;
      return {
        sealed: parsed.sealed && typeof parsed.sealed === 'object' ? parsed.sealed : {},
        unlinks: Array.isArray(parsed.unlinks) ? parsed.unlinks : [],
      };
    }
  } catch {
    // Ignore parse error
  }
  return { sealed: {}, unlinks: [] };
}

function savePendingState(state: PendingSealedState): void {
  if (Object.keys(state.sealed).length === 0 && state.unlinks.length === 0) {
    localStorage.removeItem(BIOMETRIC_PENDING_KEY);
  } else {
    localStorage.setItem(BIOMETRIC_PENDING_KEY, JSON.stringify(state));
  }
}

async function sealWithPublicKey(wrapPublicKeySpki: string, value: string): Promise<string> {
  const spkiBytes = base64ToBytes(wrapPublicKeySpki);
  const publicKey = await window.crypto.subtle.importKey(
    'spki',
    toArrayBuffer(spkiBytes),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    publicKey,
    new TextEncoder().encode(value)
  );
  return bufferToBase64(encrypted);
}

async function unsealWithPrivateKey(privateKeyJwk: JsonWebKey, sealedB64: string): Promise<string> {
  const privateKey = await window.crypto.subtle.importKey(
    'jwk',
    privateKeyJwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt']
  );
  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKey,
    toArrayBuffer(base64ToBytes(sealedB64))
  );
  return new TextDecoder().decode(decrypted);
}

// ---------- Friendly Error Translation ----------

function mapBiometricError(err: unknown): string {
  const e = err as { name?: string; message?: string };
  const name = e?.name || '';
  const msg = (e?.message || '').toLowerCase();

  if (
    msg.includes('publickey-credentials') ||
    msg.includes('permissions policy') ||
    msg.includes('permission') && msg.includes('frame')
  ) {
    return 'Fingerprint access is blocked inside this embedded preview. Open this app in a standalone browser tab to use your fingerprint sensor.';
  }
  if (name === 'SecurityError') {
    return 'Fingerprint unlock requires a secure HTTPS connection in a standalone browser tab.';
  }
  if (name === 'NotSupportedError') {
    return 'Your device or browser does not support fingerprint verification here.';
  }
  if (name === 'NotAllowedError') {
    if (msg.includes('cross-origin') || msg.includes('iframe')) {
      return 'Open this app in its own browser tab to use your fingerprint sensor.';
    }
    return 'Fingerprint scan was canceled or timed out. Tap to try again or use your passcode.';
  }
  if (name === 'InvalidStateError') {
    return 'A fingerprint credential is already registered on this device.';
  }
  if (e?.message) {
    return e.message;
  }
  return 'Fingerprint verification failed. Please try again or use your passcode.';
}

// ---------- Public API ----------

export async function checkBiometricSupport(): Promise<BiometricSupportStatus> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      isSecureContext: false,
      inIframe: false,
      reason: 'Fingerprint unlock is only available on a device browser.',
    };
  }

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  if (!window.isSecureContext) {
    return {
      supported: false,
      isSecureContext: false,
      inIframe,
      reason: 'Fingerprint unlock requires a secure HTTPS connection.',
    };
  }

  if (!('PublicKeyCredential' in window) || !navigator.credentials) {
    return {
      supported: false,
      isSecureContext: true,
      inIframe,
      reason: 'This browser does not support fingerprint / biometric unlock.',
    };
  }

  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        isSecureContext: true,
        inIframe,
        reason: 'No built-in fingerprint, Touch ID, Face ID, or device biometric sensor was detected.',
      };
    }
    return { supported: true, isSecureContext: true, inIframe };
  } catch {
    return {
      supported: false,
      isSecureContext: true,
      inIframe,
      reason: 'Could not check biometric sensor availability in this browser.',
    };
  }
}

export function isBiometricLinkedForNote(
  biometric: BiometricSettings | undefined,
  noteId: string
): boolean {
  if (!biometric?.enabled) return false;
  return (
    biometric.linkedNoteIds.includes(noteId) ||
    biometric.hasDefaultSecret
  );
}

/**
 * Registers the device's platform authenticator (Fingerprint / Touch ID / Face ID / Windows Hello)
 * and creates an encrypted biometric vault storing any initial secrets (e.g., default lock).
 */
export async function enrollBiometric(options?: {
  defaultSecret?: string;
  initialNotes?: Record<string, string>;
  autoPrompt?: boolean;
}): Promise<BiometricSettings> {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    throw new Error(support.reason || 'Fingerprint unlock is not supported on this device.');
  }

  const rpId = window.location.hostname;
  const challenge = window.crypto.getRandomValues(new Uint8Array(32));
  const userId = window.crypto.getRandomValues(new Uint8Array(16));
  const prfSalt = window.crypto.getRandomValues(new Uint8Array(32));

  let credential: PublicKeyCredential | null = null;
  try {
    credential = (await navigator.credentials.create({
      publicKey: {
        rp: {
          name: 'Secure Notes',
          id: rpId,
        },
        user: {
          id: toArrayBuffer(userId),
          name: 'local-vault-owner',
          displayName: 'Note Vault Owner',
        },
        challenge: toArrayBuffer(challenge),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256 (widely supported)
          { type: 'public-key', alg: -257 }, // RS256 fallback
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
        extensions: {
          // Request WebAuthn PRF extension when hardware supports it
          prf: {
            eval: {
              first: toArrayBuffer(prfSalt),
            },
          },
        } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (err) {
    throw new Error(mapBiometricError(err));
  }

  if (!credential) {
    throw new Error('Fingerprint enrollment was canceled.');
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  const credentialId = bufferToBase64Url(credential.rawId);

  let publicKeySpki: string | undefined;
  let publicKeyAlg: number | undefined;
  try {
    const spki = response.getPublicKey?.();
    if (spki) {
      publicKeySpki = bufferToBase64(spki);
      publicKeyAlg = response.getPublicKeyAlgorithm?.();
    }
  } catch {
    // Some browsers omit getPublicKey(); remaining WebAuthn checks still apply
  }

  // Generate RSA-OAEP keypair so new note secrets can be sealed without extra fingerprint prompts
  const wrapKeyPair = await window.crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt']
  );

  const wrapPublicKeySpki = bufferToBase64(
    await window.crypto.subtle.exportKey('spki', wrapKeyPair.publicKey)
  );
  const wrapPrivateKeyJwk = await window.crypto.subtle.exportKey('jwk', wrapKeyPair.privateKey);

  const extResults = credential.getClientExtensionResults?.() as
    | { prf?: { results?: { first?: ArrayBuffer } } }
    | undefined;
  const prfFirst = extResults?.prf?.results?.first;

  let mode: 'prf' | 'idb' = 'idb';
  let vaultKey: CryptoKey;

  if (prfFirst && prfFirst.byteLength >= 32) {
    // Hardware-backed PRF key derivation (key is never stored on disk or IndexedDB)
    mode = 'prf';
    vaultKey = await deriveKeyFromPrf(prfFirst, prfSalt);
    await deleteIdbWrapKey();
  } else {
    // Non-extractable Web Crypto key stored inside IndexedDB + verified WebAuthn assertion
    mode = 'idb';
    vaultKey = await window.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    await storeIdbWrapKey(vaultKey);
  }

  const initialNotes = options?.initialNotes ? { ...options.initialNotes } : {};
  const vaultData: BiometricVaultData = {
    notes: initialNotes,
    defaultSecret: options?.defaultSecret,
    wrapPrivateKeyJwk,
  };

  await encryptVaultData(vaultData, vaultKey, mode);
  localStorage.removeItem(BIOMETRIC_PENDING_KEY);

  return {
    enabled: true,
    credentialId,
    publicKeySpki,
    publicKeyAlg,
    rpId,
    mode,
    prfSalt: bufferToBase64Url(prfSalt),
    wrapPublicKeySpki,
    autoPrompt: options?.autoPrompt ?? true,
    linkedNoteIds: Object.keys(initialNotes),
    hasDefaultSecret: Boolean(options?.defaultSecret),
    enrolledAt: Date.now(),
  };
}

/**
 * Seals a note's secret (or default secret) into the pending encrypted queue using
 * the RSA-OAEP public key. Does NOT prompt fingerprint and never stores plaintext.
 */
export async function sealNoteSecretForBiometric(
  biometric: BiometricSettings,
  noteId: string,
  secret: string
): Promise<BiometricSettings> {
  if (!biometric.enabled || !biometric.wrapPublicKeySpki) return biometric;

  const sealedValue = await sealWithPublicKey(biometric.wrapPublicKeySpki, secret);
  const pending = loadPendingState();
  pending.sealed[noteId] = sealedValue;
  pending.unlinks = pending.unlinks.filter((id) => id !== noteId);
  savePendingState(pending);

  const nextLinked = biometric.linkedNoteIds.includes(noteId)
    ? biometric.linkedNoteIds
    : [...biometric.linkedNoteIds, noteId];

  return {
    ...biometric,
    linkedNoteIds: nextLinked,
  };
}

/**
 * Seals the default lock secret for fast fingerprint unlock on notes locked with default lock.
 */
export async function sealDefaultSecretForBiometric(
  biometric: BiometricSettings,
  secret: string
): Promise<BiometricSettings> {
  if (!biometric.enabled || !biometric.wrapPublicKeySpki) return biometric;

  const sealedValue = await sealWithPublicKey(biometric.wrapPublicKeySpki, secret);
  const pending = loadPendingState();
  pending.sealed[DEFAULT_SECRET_SLOT] = sealedValue;
  savePendingState(pending);

  return {
    ...biometric,
    hasDefaultSecret: true,
  };
}

/**
 * Removes a note from the biometric vault metadata and queues deletion from the encrypted vault.
 */
export function unlinkNoteFromBiometric(
  biometric: BiometricSettings | undefined,
  noteId: string
): BiometricSettings | undefined {
  if (!biometric?.enabled) return biometric;

  const pending = loadPendingState();
  delete pending.sealed[noteId];
  if (!pending.unlinks.includes(noteId)) {
    pending.unlinks.push(noteId);
  }
  savePendingState(pending);

  return {
    ...biometric,
    linkedNoteIds: biometric.linkedNoteIds.filter((id) => id !== noteId),
  };
}

/**
 * Removes the default lock secret from the biometric vault on next verified unlock.
 */
export function clearDefaultSecretFromBiometric(
  biometric: BiometricSettings | undefined
): BiometricSettings | undefined {
  if (!biometric?.enabled) return biometric;

  const pending = loadPendingState();
  delete pending.sealed[DEFAULT_SECRET_SLOT];
  if (!pending.unlinks.includes(DEFAULT_SECRET_SLOT)) {
    pending.unlinks.push(DEFAULT_SECRET_SLOT);
  }
  savePendingState(pending);

  return {
    ...biometric,
    hasDefaultSecret: false,
  };
}

/**
 * Completely disables fingerprint unlock and purges all biometric vault & keystore data.
 */
export async function removeBiometric(): Promise<void> {
  localStorage.removeItem(BIOMETRIC_VAULT_KEY);
  localStorage.removeItem(BIOMETRIC_PENDING_KEY);
  await deleteIdbWrapKey();
}

/**
 * Verifies the user's fingerprint via WebAuthn, validates the assertion (challenge, origin,
 * RP ID hash, UP & UV flags, and cryptographic signature), decrypts the biometric vault,
 * merges any pending sealed secrets, and returns the note's secret candidates.
 */
export async function verifyAndUnwrapBiometricVault(
  biometric: BiometricSettings
): Promise<{
  notes: Record<string, string>;
  defaultSecret?: string;
  updatedSettings: BiometricSettings;
}> {
  if (!biometric.enabled) {
    throw new Error('Fingerprint unlock is not enabled.');
  }

  const support = await checkBiometricSupport();
  if (!support.supported) {
    throw new Error(support.reason || 'Fingerprint unlock is not supported on this device.');
  }

  const challenge = window.crypto.getRandomValues(new Uint8Array(32));
  const challengeB64Url = bufferToBase64Url(challenge);
  const credentialIdBytes = base64UrlToBytes(biometric.credentialId);
  const prfSaltBytes = base64UrlToBytes(biometric.prfSalt);

  let assertion: PublicKeyCredential | null = null;
  try {
    assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        rpId: biometric.rpId,
        allowCredentials: [
          {
            type: 'public-key',
            id: toArrayBuffer(credentialIdBytes),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
        extensions:
          biometric.mode === 'prf'
            ? ({
                prf: {
                  eval: {
                    first: toArrayBuffer(prfSaltBytes),
                  },
                },
              } as AuthenticationExtensionsClientInputs)
            : undefined,
      },
    })) as PublicKeyCredential | null;
  } catch (err) {
    throw new Error(mapBiometricError(err));
  }

  if (!assertion) {
    throw new Error('Fingerprint scan was canceled.');
  }

  // 1. Verify credential ID matches enrolled credential
  const returnedId = bufferToBase64Url(assertion.rawId);
  if (returnedId !== biometric.credentialId) {
    throw new Error('Fingerprint credential mismatch. Please try again.');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;

  // 2. Verify clientDataJSON (type, fresh challenge, exact origin)
  const clientDataRaw = new Uint8Array(response.clientDataJSON);
  let clientData: { type?: string; challenge?: string; origin?: string };
  try {
    clientData = JSON.parse(new TextDecoder().decode(clientDataRaw));
  } catch {
    throw new Error('Invalid biometric response data.');
  }

  if (clientData.type !== 'webauthn.get') {
    throw new Error('Invalid biometric response type.');
  }
  if (clientData.challenge !== challengeB64Url) {
    throw new Error('Biometric verification challenge expired. Please try again.');
  }
  if (clientData.origin !== window.location.origin) {
    throw new Error('Biometric verification origin mismatch.');
  }

  // 3. Verify authenticatorData (RP ID hash, User Present, User Verified)
  const authData = new Uint8Array(response.authenticatorData);
  if (authData.byteLength < 37) {
    throw new Error('Incomplete biometric verification data.');
  }

  const expectedRpHash = new Uint8Array(
    await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(biometric.rpId))
  );
  if (!constantTimeEqual(authData.subarray(0, 32), expectedRpHash)) {
    throw new Error('Biometric verification domain mismatch.');
  }

  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw new Error('Biometric user verification was not completed.');
  }

  // 4. Verify cryptographic signature with enrolled public key when available
  if (biometric.publicKeySpki) {
    const clientDataHash = new Uint8Array(
      await window.crypto.subtle.digest('SHA-256', toArrayBuffer(clientDataRaw))
    );
    const signedData = new Uint8Array(authData.byteLength + clientDataHash.byteLength);
    signedData.set(authData, 0);
    signedData.set(clientDataHash, authData.byteLength);

    const spkiBytes = base64ToBytes(biometric.publicKeySpki);
    const sigBytes = new Uint8Array(response.signature);

    let verified = false;
    if (biometric.publicKeyAlg === -257) {
      const pubKey = await window.crypto.subtle.importKey(
        'spki',
        toArrayBuffer(spkiBytes),
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      verified = await window.crypto.subtle.verify(
        { name: 'RSASSA-PKCS1-v1_5' },
        pubKey,
        toArrayBuffer(sigBytes),
        toArrayBuffer(signedData)
      );
    } else {
      // Default ES256 (-7)
      const pubKey = await window.crypto.subtle.importKey(
        'spki',
        toArrayBuffer(spkiBytes),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      const rawSig = derToP1363(sigBytes, 32);
      verified = await window.crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        pubKey,
        toArrayBuffer(rawSig),
        toArrayBuffer(signedData)
      );
    }

    if (!verified) {
      throw new Error('Biometric signature check failed.');
    }
  }

  // 5. Derive/load AES-GCM vault wrapping key
  let vaultKey: CryptoKey;
  if (biometric.mode === 'prf') {
    const extResults = assertion.getClientExtensionResults?.() as
      | { prf?: { results?: { first?: ArrayBuffer } } }
      | undefined;
    const prfFirst = extResults?.prf?.results?.first;
    if (!prfFirst || prfFirst.byteLength < 32) {
      throw new Error('Could not read hardware key from fingerprint sensor. Please re-enroll.');
    }
    vaultKey = await deriveKeyFromPrf(prfFirst, prfSaltBytes);
  } else {
    const idbKey = await loadIdbWrapKey();
    if (!idbKey) {
      throw new Error('Biometric keystore was cleared. Please set up fingerprint unlock again.');
    }
    vaultKey = idbKey;
  }

  // 6. Decrypt vault and merge pending sealed secrets & unlinks
  const vault = await decryptVaultData(vaultKey);
  const pending = loadPendingState();
  let vaultDirty = false;

  if (pending.unlinks.length > 0) {
    for (const id of pending.unlinks) {
      if (id === DEFAULT_SECRET_SLOT) {
        if (vault.defaultSecret !== undefined) {
          delete vault.defaultSecret;
          vaultDirty = true;
        }
      } else if (vault.notes[id] !== undefined) {
        delete vault.notes[id];
        vaultDirty = true;
      }
    }
  }

  const sealedEntries = Object.entries(pending.sealed);
  if (sealedEntries.length > 0) {
    for (const [id, sealedVal] of sealedEntries) {
      try {
        const plainSecret = await unsealWithPrivateKey(vault.wrapPrivateKeyJwk, sealedVal);
        if (id === DEFAULT_SECRET_SLOT) {
          vault.defaultSecret = plainSecret;
        } else {
          vault.notes[id] = plainSecret;
        }
        vaultDirty = true;
      } catch {
        // Ignore corrupted pending entry
      }
    }
  }

  if (vaultDirty) {
    await encryptVaultData(vault, vaultKey, biometric.mode);
    localStorage.removeItem(BIOMETRIC_PENDING_KEY);
  }

  const updatedSettings: BiometricSettings = {
    ...biometric,
    linkedNoteIds: Object.keys(vault.notes),
    hasDefaultSecret: Boolean(vault.defaultSecret),
  };

  return {
    notes: vault.notes,
    defaultSecret: vault.defaultSecret,
    updatedSettings,
  };
}
