import React, { useState, useEffect } from 'react';
import { Note, BiometricSettings } from '../types';
import {
  decryptNoteData,
  formatPatternSecret,
  recoverSecretWithSecurityQuestion,
  triggerHaptic,
} from '../utils/crypto';
import {
  isBiometricLinkedForNote,
  verifyAndUnwrapBiometricVault,
} from '../utils/biometrics';
import { PinPad } from './PinPad';
import { PatternLock } from './PatternLock';
import {
  Trash2,
  Eye,
  EyeOff,
  X,
  HelpCircle,
  ShieldCheck,
  KeyRound,
  Fingerprint,
} from 'lucide-react';

interface EncryptedDeleteModalProps {
  note: Note | null;
  isOpen: boolean;
  biometric?: BiometricSettings;
  onUpdateBiometric?: (next: BiometricSettings) => void;
  onClose: () => void;
  onConfirmDelete: (noteId: string) => void;
}

export const EncryptedDeleteModal: React.FC<EncryptedDeleteModalProps> = ({
  note,
  isOpen,
  biometric,
  onUpdateBiometric,
  onClose,
  onConfirmDelete,
}) => {
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isRecovering, setIsRecovering] = useState(false);
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isBiometricScanning, setIsBiometricScanning] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPasswordInput('');
      setShowPassword(false);
      setIsRecovering(false);
      setSecurityAnswer('');
      setError(null);
      setIsVerifying(false);
      setIsBiometricScanning(false);
    }
  }, [isOpen, note?.id]);

  if (!isOpen || !note || !note.encryption) return null;

  const { lockType, data } = note.encryption;
  const hasSecurityQuestion = Boolean(data.securityQuestion);
  const isFingerprintAvailable = isBiometricLinkedForNote(biometric, note.id);

  const handleBiometricVerifyDelete = async () => {
    if (!biometric?.enabled) return;
    setIsBiometricScanning(true);
    setError(null);

    try {
      const vault = await verifyAndUnwrapBiometricVault(biometric);
      onUpdateBiometric?.(vault.updatedSettings);

      const candidates: string[] = [];
      if (vault.notes[note.id]) candidates.push(vault.notes[note.id]);
      if (vault.defaultSecret && !candidates.includes(vault.defaultSecret)) {
        candidates.push(vault.defaultSecret);
      }

      for (const secret of candidates) {
        try {
          await decryptNoteData(data, secret);
          triggerHaptic('medium');
          onConfirmDelete(note.id);
          onClose();
          return;
        } catch {
          // Try next candidate
        }
      }

      triggerHaptic('error');
      setError('This note uses a different passcode. Please verify with your passcode below.');
    } catch (err) {
      triggerHaptic('error');
      setError(
        err instanceof Error ? err.message : 'Fingerprint verification failed. Please try again.'
      );
    } finally {
      setIsBiometricScanning(false);
    }
  };

  const displayTitle = note.encryption.maskTitle
    ? note.encryption.maskedTitle || 'Locked Note'
    : note.title || 'Untitled Note';

  const verifyAndProceed = async (secret: string) => {
    setIsVerifying(true);
    setError(null);

    try {
      // Verify credentials by attempting decryption
      await decryptNoteData(data, secret);
      triggerHaptic('medium');
      onConfirmDelete(note.id);
      onClose();
    } catch {
      triggerHaptic('error');
      setError('Incorrect passcode. Protected note cannot be deleted without authorization.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput) return;
    verifyAndProceed(passwordInput);
  };

  const handlePinComplete = (pin: string) => {
    verifyAndProceed(pin);
  };

  const handlePatternComplete = (pattern: number[]) => {
    const patternSecret = formatPatternSecret(pattern);
    verifyAndProceed(patternSecret);
  };

  const handleSecurityQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!securityAnswer.trim() || !data.securityQuestion) return;

    setIsVerifying(true);
    setError(null);

    try {
      const recoveredSecret = await recoverSecretWithSecurityQuestion(
        data.securityQuestion,
        securityAnswer.trim()
      );
      // Further verify that recovered secret decrypts payload
      await decryptNoteData(data, recoveredSecret);
      triggerHaptic('medium');
      onConfirmDelete(note.id);
      onClose();
    } catch {
      triggerHaptic('error');
      setError('Incorrect answer. Protected note cannot be deleted.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      id="encrypted-delete-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div
        id="encrypted-delete-modal-card"
        className="relative w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-5 text-stone-100 flex flex-col shadow-2xl space-y-4"
      >
        {/* Close button */}
        <button
          type="button"
          id="encrypted-delete-modal-close"
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-stone-800 text-stone-400 hover:text-stone-200 flex items-center justify-center transition-colors"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header with red warning badge */}
        <div className="flex flex-col items-center text-center pt-1">
          <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-2.5">
            <Trash2 className="w-5 h-5 stroke-[2.2]" />
          </div>

          <h2 className="text-base font-semibold text-stone-100">
            Verify Password to Delete
          </h2>
          <p className="text-xs text-stone-400 mt-1 max-w-[280px] leading-relaxed">
            <span className="text-stone-200 font-medium">"{displayTitle}"</span> is encrypted. Enter its passcode to permanently delete it.
          </p>
        </div>

        {/* Normal Passcode Mode vs Security Question Recovery Mode */}
        {!isRecovering ? (
          <div className="w-full space-y-3">
            {/* Verify with Fingerprint button */}
            {biometric?.enabled && isFingerprintAvailable && (
              <div className="space-y-2">
                <button
                  type="button"
                  id="encrypted-delete-fingerprint-btn"
                  disabled={isBiometricScanning || isVerifying}
                  onClick={handleBiometricVerifyDelete}
                  className="w-full py-2.5 px-4 rounded-xl border border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Fingerprint
                    className={`w-4 h-4 shrink-0 ${isBiometricScanning ? 'animate-pulse' : ''}`}
                  />
                  <span>
                    {isBiometricScanning
                      ? 'Waiting for fingerprint...'
                      : 'Verify with Fingerprint to Delete'}
                  </span>
                </button>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 h-px bg-stone-800" />
                  <span className="text-[10px] uppercase tracking-wider text-stone-500">
                    or use {lockType}
                  </span>
                  <div className="flex-1 h-px bg-stone-800" />
                </div>
              </div>
            )}

            {/* Hint if present */}
            {data.hint && (
              <div className="px-3 py-1.5 bg-stone-800/70 border border-stone-700/60 rounded-lg flex items-center gap-2 text-xs text-stone-300">
                <HelpCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                <span className="truncate">Hint: {data.hint}</span>
              </div>
            )}

            {lockType === 'pin' && (
              <PinPad
                pinLength={4}
                onComplete={handlePinComplete}
                error={error}
                disabled={isVerifying}
              />
            )}

            {lockType === 'pattern' && (
              <PatternLock
                onComplete={handlePatternComplete}
                error={error}
                disabled={isVerifying}
              />
            )}

            {lockType === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="encrypted-delete-password-input"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-lg text-stone-100 text-sm focus:outline-none focus:border-stone-500"
                    autoFocus
                    disabled={isVerifying}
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

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-750 text-stone-300 text-xs font-semibold rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    id="encrypted-delete-confirm-btn"
                    disabled={!passwordInput || isVerifying}
                    className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isVerifying ? 'Verifying...' : 'Authorize Delete'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* If PIN or Pattern, show standard Cancel button below */}
            {lockType !== 'password' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2 bg-stone-800 hover:bg-stone-750 text-stone-300 text-xs font-semibold rounded-lg transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Forgot passcode option with Security Question */}
            {hasSecurityQuestion && (
              <div className="text-center pt-1 border-t border-stone-800">
                <button
                  type="button"
                  id="switch-to-security-question-delete"
                  onClick={() => {
                    setIsRecovering(true);
                    setError(null);
                  }}
                  className="text-xs text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 py-1"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Forgot passcode? Answer security question</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Security Question Mode for Deletion */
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
              <label className="text-xs text-stone-400">Your Answer</label>
              <input
                type="text"
                id="security-answer-delete-input"
                value={securityAnswer}
                onChange={(e) => setSecurityAnswer(e.target.value)}
                placeholder="Enter answer"
                className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-lg text-stone-100 text-sm focus:outline-none focus:border-stone-500"
                autoFocus
                disabled={isVerifying}
              />
            </div>

            {error && (
              <p className="text-xs text-rose-400 font-medium text-center">{error}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsRecovering(false);
                  setError(null);
                }}
                className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-750 text-stone-300 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1"
              >
                <KeyRound className="w-3 h-3" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                id="security-answer-delete-confirm-btn"
                disabled={!securityAnswer.trim() || isVerifying}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isVerifying ? 'Verifying...' : 'Verify & Delete'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
