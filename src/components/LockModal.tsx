import React, { useState, useEffect } from 'react';
import { LockType, Note, DefaultLockConfig, DefaultSecurityQuestion } from '../types';
import { PinPad } from './PinPad';
import { PatternLock } from './PatternLock';
import { formatPatternSecret, triggerHaptic, PRESET_SECURITY_QUESTIONS } from '../utils/crypto';
import {
  Lock,
  KeyRound,
  Grid3X3,
  Binary,
  Eye,
  EyeOff,
  X,
  Unlock,
  AlertTriangle,
  ShieldCheck,
  Check,
  HelpCircle,
} from 'lucide-react';

interface LockModalProps {
  note?: Note;
  targetNoteCount?: number;
  currentPlaintext?: { title: string; content: string };
  isOpen: boolean;
  mode?: 'lock_note' | 'set_default_lock';
  defaultLock?: DefaultLockConfig;
  defaultSecurityQuestion?: DefaultSecurityQuestion;
  onClose: () => void;
  onApplyLock: (
    lockType: LockType,
    secret: string,
    maskTitle: boolean,
    maskedTitle?: string,
    hint?: string,
    setAsDefault?: boolean,
    securityQuestion?: { question: string; answer: string; saveAsDefault?: boolean }
  ) => Promise<void>;
  onRemoveLock?: () => Promise<void>;
  onSaveDefaultLock?: (config: DefaultLockConfig) => void;
}

type Step = 'choose_method' | 'select_type' | 'enter_secret' | 'confirm_secret' | 'options';

export const LockModal: React.FC<LockModalProps> = ({
  note,
  targetNoteCount = 1,
  isOpen,
  mode = 'lock_note',
  defaultLock,
  defaultSecurityQuestion,
  onClose,
  onApplyLock,
  onRemoveLock,
  onSaveDefaultLock,
}) => {
  // Determine starting step:
  const getInitialStep = (): Step => {
    if (mode === 'set_default_lock') return 'select_type';
    if (note?.isEncrypted) return 'select_type';
    if (defaultLock) return 'choose_method';
    return 'select_type';
  };

  const [step, setStep] = useState<Step>(getInitialStep);
  const [selectedType, setSelectedType] = useState<LockType>(
    defaultLock ? defaultLock.lockType : 'pin'
  );

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [pin, setPin] = useState('');
  const [pinLength, setPinLength] = useState<number>(4);

  const [pattern, setPattern] = useState<number[]>([]);

  const [maskTitle, setMaskTitle] = useState<boolean>(
    note?.encryption?.maskTitle ?? false
  );
  const [maskedTitle, setMaskedTitle] = useState<string>(
    note?.encryption?.maskedTitle || 'Locked Note'
  );
  const [hint, setHint] = useState<string>(note?.encryption?.data?.hint || '');
  const [setAsDefault, setSetAsDefault] = useState<boolean>(!defaultLock);

  // Security Question state
  const existingSq = note?.encryption?.data?.securityQuestion;
  const initialQuestion =
    existingSq?.question ||
    defaultSecurityQuestion?.question ||
    PRESET_SECURITY_QUESTIONS[0];
  const [enableSecurityQuestion, setEnableSecurityQuestion] = useState<boolean>(true);
  const [selectedQuestion, setSelectedQuestion] = useState<string>(initialQuestion);
  const [isCustomQuestion, setIsCustomQuestion] = useState<boolean>(
    Boolean(initialQuestion && !PRESET_SECURITY_QUESTIONS.includes(initialQuestion))
  );
  const [customQuestion, setCustomQuestion] = useState<string>(
    initialQuestion && !PRESET_SECURITY_QUESTIONS.includes(initialQuestion)
      ? initialQuestion
      : ''
  );
  const [securityAnswer, setSecurityAnswer] = useState<string>(
    defaultSecurityQuestion?.answer || ''
  );
  const [showSecurityAnswer, setShowSecurityAnswer] = useState<boolean>(false);
  const [saveAsDefaultQuestion, setSaveAsDefaultQuestion] = useState<boolean>(false);

  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // Sync initial step whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setStep(getInitialStep());
      setPassword('');
      setConfirmPassword('');
      setPin('');
      setPattern([]);
      setError(null);
      setIsProcessing(false);
      setSetAsDefault(!defaultLock);

      const q =
        note?.encryption?.data?.securityQuestion?.question ||
        defaultSecurityQuestion?.question ||
        PRESET_SECURITY_QUESTIONS[0];
      setSelectedQuestion(q);
      const custom = Boolean(q && !PRESET_SECURITY_QUESTIONS.includes(q));
      setIsCustomQuestion(custom);
      setCustomQuestion(custom ? q : '');
      setSecurityAnswer(defaultSecurityQuestion?.answer || '');
      setShowSecurityAnswer(false);
      setSaveAsDefaultQuestion(false);
      setEnableSecurityQuestion(true);
    }
  }, [isOpen, mode, defaultLock, defaultSecurityQuestion, note?.isEncrypted]);

  if (!isOpen) return null;

  const handleClose = () => {
    onClose();
  };

  const handleTypeSelect = (type: LockType) => {
    setSelectedType(type);
    setStep('enter_secret');
    setError(null);
  };

  const handleInitialSecret = (val: string | number[]) => {
    setError(null);
    if (selectedType === 'pin') {
      setPin(val as string);
      setStep('confirm_secret');
    } else if (selectedType === 'pattern') {
      setPattern(val as number[]);
      setStep('confirm_secret');
    }
  };

  const handlePasswordInitial = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 4) {
      setError('Password must be at least 4 characters');
      return;
    }
    setError(null);
    setStep('confirm_secret');
  };

  const handleConfirmSecret = async (confirmedVal: string | number[]) => {
    setError(null);
    if (selectedType === 'pin') {
      if (confirmedVal !== pin) {
        setError('PINs do not match. Please try again.');
        triggerHaptic('error');
        return;
      }
    } else if (selectedType === 'pattern') {
      const p1 = pattern.join('-');
      const p2 = (confirmedVal as number[]).join('-');
      if (p1 !== p2) {
        setError('Pattern does not match. Please try again.');
        triggerHaptic('error');
        return;
      }
    }

    setStep('options');
  };

  const handlePasswordConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmPassword !== password) {
      setError('Passwords do not match. Please try again.');
      triggerHaptic('error');
      return;
    }
    setError(null);
    setStep('options');
  };

  // Lock using the saved default lock
  const handleApplyDefaultLock = async () => {
    if (!defaultLock) return;
    setIsProcessing(true);
    setError(null);

    const effectiveSq = defaultLock.securityQuestion || defaultSecurityQuestion;

    try {
      await onApplyLock(
        defaultLock.lockType,
        defaultLock.secret,
        maskTitle,
        maskTitle ? maskedTitle : undefined,
        defaultLock.hint,
        false,
        effectiveSq
          ? {
              question: effectiveSq.question,
              answer: effectiveSq.answer,
              saveAsDefault: false,
            }
          : undefined
      );
      triggerHaptic('success');
      handleClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to lock note';
      setError(msg);
      triggerHaptic('error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Finalize custom lock
  const finalizeCustomLock = async () => {
    setIsProcessing(true);
    setError(null);

    let finalSecret = '';
    if (selectedType === 'pin') finalSecret = pin;
    else if (selectedType === 'password') finalSecret = password;
    else if (selectedType === 'pattern') finalSecret = formatPatternSecret(pattern);

    const finalQuestion = isCustomQuestion ? customQuestion.trim() : selectedQuestion.trim();
    const hasValidSq =
      enableSecurityQuestion && finalQuestion.length > 0 && securityAnswer.trim().length > 0;

    // If pure 'set_default_lock' mode
    if (mode === 'set_default_lock') {
      if (onSaveDefaultLock) {
        onSaveDefaultLock({
          lockType: selectedType,
          secret: finalSecret,
          hint: hint || undefined,
          securityQuestion: hasValidSq
            ? {
                question: finalQuestion,
                answer: securityAnswer.trim(),
              }
            : undefined,
        });
      }
      triggerHaptic('success');
      handleClose();
      setIsProcessing(false);
      return;
    }

    try {
      await onApplyLock(
        selectedType,
        finalSecret,
        maskTitle,
        maskTitle ? maskedTitle : undefined,
        hint,
        setAsDefault,
        hasValidSq
          ? {
              question: finalQuestion,
              answer: securityAnswer.trim(),
              saveAsDefault: saveAsDefaultQuestion,
            }
          : undefined
      );

      if (setAsDefault && onSaveDefaultLock) {
        onSaveDefaultLock({
          lockType: selectedType,
          secret: finalSecret,
          hint: hint || undefined,
          securityQuestion: hasValidSq
            ? {
                question: finalQuestion,
                answer: securityAnswer.trim(),
              }
            : undefined,
        });
      }

      triggerHaptic('success');
      handleClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to lock note';
      setError(msg);
      triggerHaptic('error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveLock = async () => {
    if (!onRemoveLock) return;
    setIsProcessing(true);
    try {
      await onRemoveLock();
      triggerHaptic('success');
      handleClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to remove lock';
      setError(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const getLockTypeName = (type: LockType) => {
    if (type === 'pin') return 'Numeric PIN';
    if (type === 'pattern') return 'Touch Pattern';
    return 'Password';
  };

  const headerTitle =
    mode === 'set_default_lock'
      ? defaultLock
        ? 'Change Default Lock'
        : 'Set Default Lock'
      : note?.isEncrypted
      ? 'Lock Settings'
      : targetNoteCount > 1
      ? `Lock ${targetNoteCount} Notes`
      : 'Lock Note';

  return (
    <div
      id="lock-setup-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div
        id="lock-setup-modal-card"
        className="relative w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-5 text-stone-100 flex flex-col max-h-[92vh] overflow-y-auto no-scrollbar"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-stone-800 mb-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-semibold text-stone-100">
              {headerTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-7 h-7 rounded-md bg-stone-800 text-stone-400 hover:text-stone-200 flex items-center justify-center transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Existing Encrypted Note: Remove Lock option */}
        {note?.isEncrypted && (
          <div className="mb-3 p-3 bg-stone-950 border border-stone-800 rounded-xl flex items-center justify-between">
            <div className="pr-2">
              <p className="text-xs font-medium text-stone-200">Currently Locked</p>
              <p className="text-[11px] text-stone-400">Make this note unencrypted</p>
            </div>
            <button
              type="button"
              onClick={handleRemoveLock}
              disabled={isProcessing}
              className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-rose-300 text-xs font-medium inline-flex items-center gap-1 transition-colors"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock</span>
            </button>
          </div>
        )}

        {/* Step: Choose Method (Default Lock vs Custom Lock) */}
        {step === 'choose_method' && defaultLock && (
          <div className="space-y-3">
            <p className="text-xs text-stone-400">
              {targetNoteCount > 1
                ? `Choose how to lock the ${targetNoteCount} selected notes:`
                : 'Choose how to lock this note:'}
            </p>

            {/* Option 1: Use Default Lock */}
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-stone-100">
                      Use Default Lock
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-medium">
                      {defaultLock.lockType.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-stone-300 mt-0.5">
                    Fast 1-tap lock with your saved {getLockTypeName(defaultLock.lockType).toLowerCase()}
                  </p>
                  {defaultLock.hint && (
                    <p className="text-[11px] text-stone-400 mt-1">
                      Hint: {defaultLock.hint}
                    </p>
                  )}
                </div>
              </div>

              {/* Mask Title toggle for default lock */}
              {targetNoteCount === 1 && (
                <div className="pt-2 border-t border-amber-500/20 flex items-center justify-between text-xs text-stone-300">
                  <span>Mask note title in list</span>
                  <input
                    type="checkbox"
                    checked={maskTitle}
                    onChange={(e) => setMaskTitle(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                </div>
              )}

              <button
                type="button"
                id="apply-default-lock-button"
                disabled={isProcessing}
                onClick={handleApplyDefaultLock}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>
                  {isProcessing
                    ? 'Locking...'
                    : targetNoteCount > 1
                    ? `Lock ${targetNoteCount} notes with Default Lock`
                    : 'Lock with Default Lock'}
                </span>
              </button>
            </div>

            <div className="relative py-1 flex items-center justify-center">
              <div className="border-t border-stone-800 w-full" />
              <span className="bg-stone-900 px-2.5 text-[11px] text-stone-500 uppercase tracking-wider absolute">
                or
              </span>
            </div>

            {/* Option 2: Add Custom Lock */}
            <button
              type="button"
              id="choose-custom-lock-button"
              onClick={() => {
                setStep('select_type');
                setError(null);
              }}
              className="w-full text-left p-3.5 rounded-xl bg-stone-950 hover:bg-stone-850 border border-stone-800 hover:border-stone-700 transition-colors flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-lg bg-stone-800 text-stone-300 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4 text-amber-400" />
              </div>
              <div className="flex-1">
                <span className="text-sm font-semibold text-stone-200 block">
                  Add Custom Lock to {targetNoteCount > 1 ? 'these notes' : 'this note'}
                </span>
                <span className="text-xs text-stone-400 block">
                  Choose a unique PIN, pattern, or password
                </span>
              </div>
            </button>
          </div>
        )}

        {/* Step: Select Lock Type */}
        {step === 'select_type' && (
          <div className="space-y-3">
            <p className="text-xs text-stone-400">
              {mode === 'set_default_lock'
                ? 'Choose your preferred default lock format:'
                : 'Choose a custom lock format for this specific note:'}
            </p>

            <div className="grid grid-cols-1 gap-2">
              {/* PIN Card */}
              <button
                type="button"
                id="select-lock-type-pin"
                onClick={() => handleTypeSelect('pin')}
                className="w-full text-left p-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-stone-700 transition-colors flex items-center gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-stone-800 text-amber-400 flex items-center justify-center shrink-0">
                  <Binary className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-sm font-semibold text-stone-100 block">
                    Numeric PIN
                  </span>
                  <span className="text-xs text-stone-400 block">
                    4 or 6-digit passcode
                  </span>
                </div>
              </button>

              {/* Pattern Card */}
              <button
                type="button"
                id="select-lock-type-pattern"
                onClick={() => handleTypeSelect('pattern')}
                className="w-full text-left p-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-stone-700 transition-colors flex items-center gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-stone-800 text-amber-400 flex items-center justify-center shrink-0">
                  <Grid3X3 className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-sm font-semibold text-stone-100 block">
                    Pattern
                  </span>
                  <span className="text-xs text-stone-400 block">
                    Draw a gesture on a 3x3 grid
                  </span>
                </div>
              </button>

              {/* Password Card */}
              <button
                type="button"
                id="select-lock-type-password"
                onClick={() => handleTypeSelect('password')}
                className="w-full text-left p-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-stone-700 transition-colors flex items-center gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-stone-800 text-amber-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-sm font-semibold text-stone-100 block">
                    Password
                  </span>
                  <span className="text-xs text-stone-400 block">
                    Alphanumeric passphrase
                  </span>
                </div>
              </button>
            </div>

            {defaultLock && mode !== 'set_default_lock' && (
              <button
                type="button"
                onClick={() => setStep('choose_method')}
                className="w-full text-center text-xs text-stone-400 hover:text-stone-200 pt-1"
              >
                Back to default lock option
              </button>
            )}
          </div>
        )}

        {/* Step: Enter Secret */}
        {step === 'enter_secret' && (
          <div className="flex flex-col items-center">
            <div className="text-center mb-3">
              <h3 className="text-sm font-semibold text-stone-200">
                {selectedType === 'pin' && 'Set a PIN'}
                {selectedType === 'pattern' && 'Draw a Pattern'}
                {selectedType === 'password' && 'Enter a Password'}
              </h3>
              <p className="text-xs text-stone-400">
                {selectedType === 'pin' && `Choose a ${pinLength}-digit PIN`}
                {selectedType === 'pattern' && 'Connect at least 4 dots'}
                {selectedType === 'password' && 'At least 4 characters'}
              </p>
            </div>

            {selectedType === 'pin' && (
              <div className="w-full">
                <div className="flex justify-center gap-1.5 mb-2">
                  <button
                    type="button"
                    onClick={() => setPinLength(4)}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                      pinLength === 4
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    4 Digits
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinLength(6)}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                      pinLength === 6
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    6 Digits
                  </button>
                </div>
                <PinPad
                  pinLength={pinLength}
                  onComplete={handleInitialSecret}
                  error={error}
                />
              </div>
            )}

            {selectedType === 'pattern' && (
              <PatternLock onComplete={handleInitialSecret} error={error} />
            )}

            {selectedType === 'password' && (
              <form onSubmit={handlePasswordInitial} className="w-full space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="setup-password-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-lg text-stone-100 text-sm focus:outline-none focus:border-stone-500"
                    autoFocus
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
                  <p className="text-xs text-rose-400 text-center font-medium">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={password.length < 4}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-stone-950 font-semibold text-sm rounded-lg transition-colors"
                >
                  Continue
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                setStep('select_type');
                setError(null);
              }}
              className="mt-3 text-xs text-stone-400 hover:text-stone-200"
            >
              Choose different lock type
            </button>
          </div>
        )}

        {/* Step: Confirm Secret */}
        {step === 'confirm_secret' && (
          <div className="flex flex-col items-center">
            <div className="text-center mb-3">
              <h3 className="text-sm font-semibold text-stone-200">
                Confirm your {selectedType}
              </h3>
              <p className="text-xs text-stone-400">
                Re-enter to verify you remember it
              </p>
            </div>

            {selectedType === 'pin' && (
              <PinPad
                pinLength={pinLength}
                onComplete={handleConfirmSecret}
                error={error}
              />
            )}

            {selectedType === 'pattern' && (
              <PatternLock onComplete={handleConfirmSecret} error={error} />
            )}

            {selectedType === 'password' && (
              <form onSubmit={handlePasswordConfirm} className="w-full space-y-3">
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="setup-confirm-password-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 rounded-lg text-stone-100 text-sm focus:outline-none focus:border-stone-500"
                    autoFocus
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
                  <p className="text-xs text-rose-400 text-center font-medium">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={confirmPassword.length < 4}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-stone-950 font-semibold text-sm rounded-lg transition-colors"
                >
                  Confirm & Continue
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => {
                setStep('enter_secret');
                setError(null);
              }}
              className="mt-3 text-xs text-stone-400 hover:text-stone-200"
            >
              Back
            </button>
          </div>
        )}

        {/* Step: Options (Mask Title, Hint, Set As Default) */}
        {step === 'options' && (
          <div className="space-y-3">
            {/* Mask Title Toggle (only for note locking) */}
            {mode !== 'set_default_lock' && targetNoteCount === 1 && (
              <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-medium text-stone-200 block">
                      Mask Note Title
                    </span>
                    <span className="text-[11px] text-stone-400 block">
                      Hide original title from the notes list
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    id="mask-title-toggle"
                    checked={maskTitle}
                    onChange={(e) => setMaskTitle(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                </div>

                {maskTitle && (
                  <input
                    type="text"
                    id="masked-title-input"
                    value={maskedTitle}
                    onChange={(e) => setMaskedTitle(e.target.value)}
                    placeholder="e.g. Locked Note"
                    className="w-full px-3 py-1.5 bg-stone-900 border border-stone-700 rounded-lg text-stone-200 text-xs focus:outline-none focus:border-stone-500"
                  />
                )}
              </div>
            )}

            {/* Set as Default Lock checkbox */}
            {mode !== 'set_default_lock' && (
              <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-stone-200 block">
                    Save as Default Lock
                  </span>
                  <span className="text-[11px] text-stone-400 block">
                    Use for fast 1-tap locking on other notes
                  </span>
                </div>
                <input
                  type="checkbox"
                  id="set-as-default-toggle"
                  checked={setAsDefault}
                  onChange={(e) => setSetAsDefault(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
              </div>
            )}

            {/* Security Question (for Recovery) */}
            <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <div>
                    <span className="text-xs font-semibold text-stone-200 block">
                      Recovery Security Question
                    </span>
                    <span className="text-[11px] text-stone-400 block">
                      Helps unlock if you ever forget your {selectedType}
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  id="enable-security-question-toggle"
                  checked={enableSecurityQuestion}
                  onChange={(e) => setEnableSecurityQuestion(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
              </div>

              {enableSecurityQuestion && (
                <div className="space-y-2.5 pt-2 border-t border-stone-800/80">
                  <div>
                    <label className="text-[11px] text-stone-400 block mb-1">
                      Choose Question
                    </label>
                    <select
                      id="security-question-dropdown"
                      value={isCustomQuestion ? 'custom' : selectedQuestion}
                      onChange={(e) => {
                        if (e.target.value === 'custom') {
                          setIsCustomQuestion(true);
                        } else {
                          setIsCustomQuestion(false);
                          setSelectedQuestion(e.target.value);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-stone-900 border border-stone-700 rounded-lg text-stone-200 text-xs focus:outline-none focus:border-stone-500"
                    >
                      {PRESET_SECURITY_QUESTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                      <option value="custom">Write custom question...</option>
                    </select>
                  </div>

                  {isCustomQuestion && (
                    <div>
                      <label className="text-[11px] text-stone-400 block mb-1">
                        Custom Question
                      </label>
                      <input
                        type="text"
                        id="custom-security-question-input"
                        value={customQuestion}
                        onChange={(e) => setCustomQuestion(e.target.value)}
                        placeholder="e.g. What was my first concert?"
                        className="w-full px-2.5 py-1.5 bg-stone-900 border border-stone-700 rounded-lg text-stone-200 text-xs focus:outline-none focus:border-stone-500"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] text-stone-400 block mb-1">
                      Secret Answer
                    </label>
                    <div className="relative">
                      <input
                        type={showSecurityAnswer ? 'text' : 'password'}
                        id="security-answer-input"
                        value={securityAnswer}
                        onChange={(e) => setSecurityAnswer(e.target.value)}
                        placeholder="Enter answer (case-insensitive)"
                        className="w-full px-2.5 py-1.5 pr-8 bg-stone-900 border border-stone-700 rounded-lg text-stone-200 text-xs focus:outline-none focus:border-stone-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecurityAnswer(!showSecurityAnswer)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200"
                      >
                        {showSecurityAnswer ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {mode !== 'set_default_lock' && (
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] text-stone-400">
                        Save question & answer for future notes
                      </span>
                      <input
                        type="checkbox"
                        id="save-default-security-question-toggle"
                        checked={saveAsDefaultQuestion}
                        onChange={(e) => setSaveAsDefaultQuestion(e.target.checked)}
                        className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Optional Hint */}
            <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl space-y-1">
              <label className="text-xs font-medium text-stone-300 block">
                Passcode Hint (Optional)
              </label>
              <input
                type="text"
                id="lock-hint-input"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="e.g. Year of graduation"
                className="w-full px-3 py-1.5 bg-stone-900 border border-stone-700 rounded-lg text-stone-200 text-xs focus:outline-none focus:border-stone-500"
              />
            </div>

            {/* Security Notice */}
            <div className="flex items-start gap-1.5 text-[11px] text-stone-400 px-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-amber-500 mt-0.5" />
              <span>
                {enableSecurityQuestion && securityAnswer.trim()
                  ? 'If you forget your passcode, you can recover access using your security question.'
                  : 'Without a security question, forgotten passcodes cannot be recovered on-device.'}
              </span>
            </div>

            {error && (
              <p className="text-xs text-rose-400 font-medium">{error}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep('confirm_secret')}
                className="flex-1 py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold rounded-lg transition-colors"
              >
                Back
              </button>
              <button
                type="button"
                id="confirm-encrypt-button"
                disabled={isProcessing}
                onClick={finalizeCustomLock}
                className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
              >
                {isProcessing
                  ? 'Saving...'
                  : mode === 'set_default_lock'
                  ? 'Save Default Lock'
                  : targetNoteCount > 1
                  ? `Lock ${targetNoteCount} Notes`
                  : 'Lock Note'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
