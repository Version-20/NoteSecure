import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Note, NoteImage, NoteAttachment, BiometricSettings } from '../types';
import {
  decryptNoteData,
  formatPatternSecret,
  recoverSecretWithSecurityQuestion,
  triggerHaptic,
} from '../utils/crypto';
import {
  checkBiometricSupport,
  isBiometricLinkedForNote,
  verifyAndUnwrapBiometricVault,
} from '../utils/biometrics';
import { PinPad } from './PinPad';
import { PatternLock } from './PatternLock';
import {
  Lock,
  Eye,
  EyeOff,
  X,
  HelpCircle,
  ShieldCheck,
  KeyRound,
  AlertCircle,
  Fingerprint,
} from 'lucide-react';

interface UnlockModalProps {
  note: Note;
  isOpen: boolean;
  biometric?: BiometricSettings;
  onUpdateBiometric?: (next: BiometricSettings) => void;
  onOpenBiometricSettings?: () => void;
  onClose: () => void;
  onUnlockSuccess: (
    noteId: string,
    secret: string,
    decryptedTitle: string,
    decryptedContent: string,
    decryptedImages?: NoteImage[],
    decryptedAttachments?: NoteAttachment[],
    viaBiometric?: boolean
  ) => void;
}

export const UnlockModal: React.FC<UnlockModalProps> = ({
  note,
  isOpen,
  biometric,
  onUpdateBiometric,
  onOpenBiometricSettings,
  onClose,
  onUnlockSuccess,
}) => {
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isRecovering, setIsRecovering] = useState(false);
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [noQuestionNotice, setNoQuestionNotice] = useState(false);

  const [isBiometricScanning, setIsBiometricScanning] = useState(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [biometricSupported, setBiometricSupported] = useState<boolean>(false);
  const autoPromptedKeyRef = useRef<string | null>(null);

  const isFingerprintAvailable = isBiometricLinkedForNote(biometric, note.id);

  const attemptBiometricUnlock = useCallback(async () => {
    if (!biometric?.enabled || !note.encryption) return;

    setIsBiometricScanning(true);
    setBiometricError(null);
    setError(null);

    try {
      const vault = await verifyAndUnwrapBiometricVault(biometric);
      onUpdateBiometric?.(vault.updatedSettings);

      const candidates: string[] = [];
      if (vault.notes[note.id]) {
        candidates.push(vault.notes[note.id]);
      }
      if (vault.defaultSecret && !candidates.includes(vault.defaultSecret)) {
        candidates.push(vault.defaultSecret);
      }

      if (candidates.length === 0) {
        triggerHaptic('error');
        setBiometricError('Unlock this note once with your passcode to link it to fingerprint.');
        return;
      }

      for (const secret of candidates) {
        try {
          const decrypted = await decryptNoteData(note.encryption.data, secret);
          triggerHaptic('success');
          onUnlockSuccess(
            note.id,
            secret,
            decrypted.title || note.title,
            decrypted.content || '',
            decrypted.images || [],
            decrypted.attachments || [],
            true
          );
          onClose();
          return;
        } catch {
          // Try next candidate
        }
      }

      triggerHaptic('error');
      setBiometricError('This note uses a different passcode. Enter it once below to link fingerprint.');
    } catch (err) {
      triggerHaptic('error');
      const message =
        err instanceof Error ? err.message : 'Fingerprint verification failed. Please try again.';
      setBiometricError(message);
    } finally {
      setIsBiometricScanning(false);
    }
  }, [biometric, note, onClose, onUnlockSuccess, onUpdateBiometric]);

  useEffect(() => {
    if (isOpen) {
      setPasswordInput('');
      setShowPassword(false);
      setIsRecovering(false);
      setSecurityAnswer('');
      setError(null);
      setIsDecrypting(false);
      setNoQuestionNotice(false);
      setIsBiometricScanning(false);
      setBiometricError(null);

      checkBiometricSupport().then((status) => {
        setBiometricSupported(status.supported);
      });
    } else {
      autoPromptedKeyRef.current = null;
    }
  }, [isOpen, note.id]);

  // Auto-prompt fingerprint once when modal opens if enabled & linked
  useEffect(() => {
    if (!isOpen || !biometric?.enabled || !biometric.autoPrompt || !isFingerprintAvailable || isRecovering) {
      return;
    }
    const promptKey = `${note.id}`;
    if (autoPromptedKeyRef.current === promptKey) return;
    autoPromptedKeyRef.current = promptKey;

    const timer = window.setTimeout(() => {
      attemptBiometricUnlock();
    }, 150);

    return () => window.clearTimeout(timer);
  }, [isOpen, biometric?.enabled, biometric?.autoPrompt, isFingerprintAvailable, isRecovering, note.id, attemptBiometricUnlock]);

  if (!isOpen || !note.encryption) return null;

  const { lockType, data } = note.encryption;
  const hasSecurityQuestion = Boolean(data.securityQuestion);

  const attemptUnlock = async (secret: string) => {
    setIsDecrypting(true);
    setError(null);

    try {
      const decrypted = await decryptNoteData(data, secret);
      triggerHaptic('success');
      onUnlockSuccess(
        note.id,
        secret,
        decrypted.title || note.title,
        decrypted.content || '',
        decrypted.images || [],
        decrypted.attachments || []
      );
      onClose();
    } catch {
      triggerHaptic('error');
      setError('Incorrect passcode. Please try again.');
    } finally {
      setIsDecrypting(false);
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput) return;
    attemptUnlock(passwordInput);
  };

  const handlePatternComplete = (pattern: number[]) => {
    const patternSecret = formatPatternSecret(pattern);
    attemptUnlock(patternSecret);
  };

  const handlePinComplete = (pin: string) => {
    attemptUnlock(pin);
  };

  const handleSecurityQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!securityAnswer.trim() || !data.securityQuestion) return;

    setIsDecrypting(true);
    setError(null);

    try {
      const recoveredSecret = await recoverSecretWithSecurityQuestion(
        data.securityQuestion,
        securityAnswer.trim()
      );
      const decrypted = await decryptNoteData(data, recoveredSecret);
      triggerHaptic('success');
      onUnlockSuccess(
        note.id,
        recoveredSecret,
        decrypted.title || note.title,
        decrypted.content || '',
        decrypted.images || [],
        decrypted.attachments || []
      );
      onClose();
    } catch {
      triggerHaptic('error');
      setError('Incorrect answer. Please try again.');
    } finally {
      setIsDecrypting(false);
    }
  };

  const displayTitle = note.encryption.maskTitle
    ? note.encryption.maskedTitle || 'Locked Note'
    : note.title || 'Untitled Note';

  return (
    <div
      id="unlock-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div
        id="unlock-modal-card"
        className="relative w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-5 text-stone-100 flex flex-col shadow-2xl"
      >
        {/* Close button */}
        <button
          type="button"
          id="unlock-modal-close"
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-stone-800 text-stone-400 hover:text-stone-200 flex items-center justify-center transition-colors"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title / Icon */}
        <div className="flex flex-col items-center text-center mt-1 mb-4">
          <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700/60 text-amber-400 flex items-center justify-center mb-2.5">
            {isRecovering ? (
              <ShieldCheck className="w-5 h-5 text-amber-400" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>

          <h2 className="text-base font-semibold text-stone-100 line-clamp-1">
            {isRecovering ? 'Passcode Recovery' : displayTitle}
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            {isRecovering
              ? 'Answer your security question to unlock'
              : lockType === 'pin'
              ? 'Enter PIN to unlock'
              : lockType === 'pattern'
              ? 'Draw pattern to unlock'
              : 'Enter password to unlock'}
          </p>
        </div>

        {/* Normal Passcode Mode */}
        {!isRecovering ? (
          <div className="w-full space-y-3">
            {/* Fingerprint Quick Unlock Button */}
            {biometric?.enabled && isFingerprintAvailable && (
              <div className="space-y-2">
                <button
                  type="button"
                  id="unlock-with-fingerprint-btn"
                  disabled={isBiometricScanning || isDecrypting}
                  onClick={attemptBiometricUnlock}
                  className={`w-full py-3 px-4 rounded-xl border flex items-center justify-center gap-2.5 text-sm font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                    isBiometricScanning
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-amber-500/12 hover:bg-amber-500/20 border-amber-500/40 text-amber-300 hover:text-amber-200'
                  }`}
                >
                  <Fingerprint
                    className={`w-5 h-5 shrink-0 ${isBiometricScanning ? 'animate-pulse' : ''}`}
                  />
                  <span>
                    {isBiometricScanning
                      ? 'Waiting for fingerprint...'
                      : 'Unlock with Fingerprint'}
                  </span>
                </button>

                {biometricError && (
                  <p className="text-[11px] text-rose-400 text-center leading-snug px-1">
                    {biometricError}
                  </p>
                )}

                <div className="flex items-center gap-2.5 pt-0.5">
                  <div className="flex-1 h-px bg-stone-800" />
                  <span className="text-[10px] uppercase tracking-wider text-stone-500">
                    or use {lockType}
                  </span>
                  <div className="flex-1 h-px bg-stone-800" />
                </div>
              </div>
            )}

            {/* Notice if fingerprint is enabled globally, but not linked to this note yet */}
            {biometric?.enabled && !isFingerprintAvailable && (
              <div className="px-3 py-2 bg-stone-800/60 border border-stone-700/60 rounded-lg flex items-center gap-2 text-[11px] text-stone-300">
                <Fingerprint className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                <span>Unlock once with your {lockType} to link fingerprint.</span>
              </div>
            )}

            {/* Hint banner if present */}
            {data.hint && (
              <div className="px-3 py-2 bg-stone-800/80 border border-stone-700/60 rounded-lg flex items-center gap-2 text-xs text-stone-300">
                <HelpCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                <span className="truncate">Hint: {data.hint}</span>
              </div>
            )}

            {/* Lock Input */}
            {lockType === 'pin' && (
              <PinPad
                pinLength={4}
                onComplete={handlePinComplete}
                error={error}
                disabled={isDecrypting}
              />
            )}

            {lockType === 'pattern' && (
              <PatternLock
                onComplete={handlePatternComplete}
                error={error}
                disabled={isDecrypting}
              />
            )}

            {lockType === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="w-full space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="unlock-password-input"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-lg text-stone-100 text-sm focus:outline-none focus:border-stone-500"
                    autoFocus
                    disabled={isDecrypting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {error && (
                  <p className="text-xs text-rose-400 font-medium text-center">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  id="unlock-password-submit"
                  disabled={!passwordInput || isDecrypting}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-stone-950 font-semibold text-sm rounded-lg transition-colors"
                >
                  {isDecrypting ? 'Unlocking...' : 'Unlock'}
                </button>
              </form>
            )}

            {/* Forgot Passcode & Fingerprint Setup Options */}
            <div className="pt-2 text-center border-t border-stone-800 space-y-1.5">
              {!biometric?.enabled && onOpenBiometricSettings && biometricSupported && (
                <div>
                  <button
                    type="button"
                    id="unlock-setup-fingerprint-btn"
                    onClick={onOpenBiometricSettings}
                    className="text-xs text-stone-300 hover:text-amber-300 font-medium inline-flex items-center gap-1.5 py-1 transition-colors cursor-pointer"
                  >
                    <Fingerprint className="w-3.5 h-3.5 text-amber-400" />
                    <span>Set up Fingerprint Unlock</span>
                  </button>
                </div>
              )}

              {hasSecurityQuestion ? (
                <button
                  type="button"
                  id="unlock-forgot-password-btn"
                  onClick={() => {
                    setIsRecovering(true);
                    setError(null);
                  }}
                  className="text-xs text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1.5 py-1 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Forgot passcode? Answer security question</span>
                </button>
              ) : (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    id="no-recovery-question-notice-btn"
                    onClick={() => setNoQuestionNotice(!noQuestionNotice)}
                    className="text-[11px] text-stone-400 hover:text-stone-300 transition-colors"
                  >
                    Forgot passcode?
                  </button>
                  {noQuestionNotice && (
                    <div className="p-2 bg-stone-950 border border-stone-800 rounded-lg text-[11px] text-stone-400 text-left flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400 mt-0.5" />
                      <span>
                        No security question was configured for this note. Please try your passcode again, or use the hint above.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Security Question Recovery View */
          <form onSubmit={handleSecurityQuestionSubmit} className="space-y-3.5">
            <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl space-y-1">
              <span className="text-[11px] text-amber-400 font-medium flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Security Question</span>
              </span>
              <p className="text-xs font-semibold text-stone-100 leading-relaxed">
                {data.securityQuestion?.question}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-stone-400">Your Secret Answer</label>
              <input
                type="text"
                id="unlock-security-answer-input"
                value={securityAnswer}
                onChange={(e) => setSecurityAnswer(e.target.value)}
                placeholder="Enter answer (case-insensitive)"
                className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-lg text-stone-100 text-sm focus:outline-none focus:border-stone-500"
                autoFocus
                disabled={isDecrypting}
              />
            </div>

            {error && (
              <p className="text-xs text-rose-400 font-medium text-center">
                {error}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                id="unlock-recovery-back-btn"
                onClick={() => {
                  setIsRecovering(false);
                  setError(null);
                }}
                className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-750 text-stone-300 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                id="unlock-recovery-submit-btn"
                disabled={!securityAnswer.trim() || isDecrypting}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isDecrypting ? 'Verifying...' : 'Verify & Unlock'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

