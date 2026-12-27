import React, { useRef, useState, useEffect } from 'react';
import { SecuritySettings, Note, DefaultLockConfig, DefaultSecurityQuestion } from '../types';
import {
  X,
  Lock,
  Download,
  Upload,
  Clock,
  Check,
  ShieldCheck,
  Moon,
  Sun,
  KeyRound,
  Eye,
  EyeOff,
  Fingerprint,
  AlertCircle,
} from 'lucide-react';
import { triggerHaptic, PRESET_SECURITY_QUESTIONS } from '../utils/crypto';
import {
  checkBiometricSupport,
  enrollBiometric,
  removeBiometric,
  verifyAndUnwrapBiometricVault,
  clearDefaultSecretFromBiometric,
  BiometricSupportStatus,
} from '../utils/biometrics';
import { LockModal } from './LockModal';

interface PrivacySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: SecuritySettings;
  onUpdateSettings: (newSettings: SecuritySettings) => void;
  onToggleTheme?: (nextDarkMode: boolean) => void;
  notes: Note[];
  onImportNotes: (imported: Note[]) => void;
  onLockAllSession: () => void;
}

export const PrivacySettingsModal: React.FC<PrivacySettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onToggleTheme,
  notes,
  onImportNotes,
  onLockAllSession,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSettingDefaultLock, setIsSettingDefaultLock] = useState<boolean>(false);

  const defaultLock = settings.defaultLock;
  const activeSecurityQuestion =
    settings.defaultSecurityQuestion || defaultLock?.securityQuestion;

  const [isEditingSecurityQuestion, setIsEditingSecurityQuestion] = useState(false);
  const [selectedQuestion, setSelectedQuestion] = useState<string>(
    activeSecurityQuestion?.question || PRESET_SECURITY_QUESTIONS[0]
  );
  const [isCustomQuestion, setIsCustomQuestion] = useState<boolean>(
    Boolean(
      activeSecurityQuestion?.question &&
        !PRESET_SECURITY_QUESTIONS.includes(activeSecurityQuestion.question)
    )
  );
  const [customQuestion, setCustomQuestion] = useState<string>(
    activeSecurityQuestion?.question &&
      !PRESET_SECURITY_QUESTIONS.includes(activeSecurityQuestion.question)
      ? activeSecurityQuestion.question
      : ''
  );
  const [securityAnswer, setSecurityAnswer] = useState<string>(
    activeSecurityQuestion?.answer || ''
  );
  const [showSecurityAnswer, setShowSecurityAnswer] = useState<boolean>(false);
  const [securityQuestionError, setSecurityQuestionError] = useState<string | null>(null);

  // Fingerprint / Biometric state
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);
  const [isBiometricBusy, setIsBiometricBusy] = useState<boolean>(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const activeSq = settings.defaultSecurityQuestion || settings.defaultLock?.securityQuestion;
      setIsEditingSecurityQuestion(false);
      setSelectedQuestion(activeSq?.question || PRESET_SECURITY_QUESTIONS[0]);
      const isCustom = Boolean(
        activeSq?.question && !PRESET_SECURITY_QUESTIONS.includes(activeSq.question)
      );
      setIsCustomQuestion(isCustom);
      setCustomQuestion(isCustom && activeSq?.question ? activeSq.question : '');
      setSecurityAnswer(activeSq?.answer || '');
      setShowSecurityAnswer(false);
      setSecurityQuestionError(null);
      setIsSettingDefaultLock(false);
      setBiometricError(null);
      setIsBiometricBusy(false);

      checkBiometricSupport().then(setBiometricSupport);
    }
  }, [isOpen, settings.defaultSecurityQuestion, settings.defaultLock]);

  if (!isOpen) return null;

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleExportBackup = () => {
    triggerHaptic('light');
    const dataStr = JSON.stringify(notes, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `notes-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showFeedback('Backup file exported');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text) as Note[];
        if (Array.isArray(parsed)) {
          onImportNotes(parsed);
          triggerHaptic('success');
          showFeedback(`Restored ${parsed.length} notes`);
        } else {
          showFeedback('Invalid backup file');
        }
      } catch {
        showFeedback('Failed to read file');
      }
    };
    reader.readAsText(file);
  };

  const handleSaveDefaultLock = (newLock: DefaultLockConfig) => {
    onUpdateSettings({
      ...settings,
      defaultLock: newLock,
    });
    showFeedback(`Default ${newLock.lockType.toUpperCase()} lock saved`);
    setIsSettingDefaultLock(false);
  };

  const handleRemoveDefaultLock = () => {
    triggerHaptic('light');
    onUpdateSettings({
      ...settings,
      defaultLock: undefined,
      biometric: clearDefaultSecretFromBiometric(settings.biometric),
    });
    showFeedback('Default lock removed');
  };

  const handleEnableFingerprint = async () => {
    setIsBiometricBusy(true);
    setBiometricError(null);
    try {
      const enrolled = await enrollBiometric({
        defaultSecret: settings.defaultLock?.secret,
        autoPrompt: true,
      });
      onUpdateSettings({
        ...settings,
        biometric: enrolled,
      });
      triggerHaptic('success');
      showFeedback('Fingerprint unlock enabled');
    } catch (err) {
      triggerHaptic('error');
      setBiometricError(
        err instanceof Error ? err.message : 'Could not enable fingerprint unlock.'
      );
    } finally {
      setIsBiometricBusy(false);
    }
  };

  const handleTestFingerprint = async () => {
    if (!settings.biometric?.enabled) return;
    setIsBiometricBusy(true);
    setBiometricError(null);
    try {
      const result = await verifyAndUnwrapBiometricVault(settings.biometric);
      onUpdateSettings({
        ...settings,
        biometric: result.updatedSettings,
      });
      triggerHaptic('success');
      showFeedback('Fingerprint verified');
    } catch (err) {
      triggerHaptic('error');
      setBiometricError(
        err instanceof Error ? err.message : 'Fingerprint verification failed.'
      );
    } finally {
      setIsBiometricBusy(false);
    }
  };

  const handleDisableFingerprint = async () => {
    setIsBiometricBusy(true);
    setBiometricError(null);
    try {
      await removeBiometric();
      onUpdateSettings({
        ...settings,
        biometric: undefined,
      });
      triggerHaptic('light');
      showFeedback('Fingerprint unlock removed');
    } finally {
      setIsBiometricBusy(false);
    }
  };

  const handleSaveSecurityQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const finalQuestion = isCustomQuestion ? customQuestion.trim() : selectedQuestion.trim();
    if (!finalQuestion) {
      setSecurityQuestionError('Please specify a security question.');
      return;
    }
    if (!securityAnswer.trim()) {
      setSecurityQuestionError('Please enter an answer to your question.');
      return;
    }

    const newSq: DefaultSecurityQuestion = {
      question: finalQuestion,
      answer: securityAnswer.trim(),
    };

    onUpdateSettings({
      ...settings,
      defaultSecurityQuestion: newSq,
      defaultLock: settings.defaultLock
        ? {
            ...settings.defaultLock,
            securityQuestion: newSq,
          }
        : undefined,
    });

    triggerHaptic('success');
    showFeedback('Security question saved');
    setIsEditingSecurityQuestion(false);
    setSecurityQuestionError(null);
  };

  const handleRemoveSecurityQuestion = () => {
    triggerHaptic('light');
    onUpdateSettings({
      ...settings,
      defaultSecurityQuestion: undefined,
      defaultLock: settings.defaultLock
        ? {
            ...settings.defaultLock,
            securityQuestion: undefined,
          }
        : undefined,
    });
    showFeedback('Security question removed');
  };

  return (
    <>
      <div
        id="privacy-settings-modal-backdrop"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
      >
        <div
          id="privacy-settings-card"
          className="relative w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-5 text-stone-100 flex flex-col max-h-[90vh] overflow-y-auto no-scrollbar space-y-4"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-stone-800">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-400" />
              <h2 className="text-base font-semibold text-stone-100">
                Security & Settings
              </h2>
            </div>
            <button
              type="button"
              id="privacy-settings-close-button"
              onClick={onClose}
              className="w-7 h-7 rounded-md bg-stone-800 text-stone-400 hover:text-stone-200 flex items-center justify-center transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {feedback && (
            <div className="px-3 py-2 bg-stone-800 border border-stone-700 rounded-lg text-xs text-stone-200 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Appearance / Theme Switch */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Appearance
            </h3>
            <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-stone-800 flex items-center justify-center text-amber-400 shrink-0">
                  {settings.darkMode !== false ? (
                    <Moon className="w-4 h-4" />
                  ) : (
                    <Sun className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-medium text-stone-200">Dark mode</p>
                  <p className="text-[11px] text-stone-400">
                    Toggle dark or light appearance
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={settings.darkMode !== false}
                id="dark-mode-toggle-switch"
                onClick={() => {
                  triggerHaptic('light');
                  const nextMode = !(settings.darkMode !== false);
                  if (onToggleTheme) {
                    onToggleTheme(nextMode);
                  } else {
                    onUpdateSettings({
                      ...settings,
                      darkMode: nextMode,
                    });
                  }
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  settings.darkMode !== false ? 'bg-amber-500' : 'bg-stone-700'
                }`}
              >
                <span className="sr-only">Toggle dark mode</span>
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    settings.darkMode !== false ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Local device statement */}
          <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-400 space-y-1">
            <p className="font-medium text-stone-300">Local-only storage</p>
            <p className="text-[11px] leading-relaxed">
              Notes and encryption keys stay strictly inside this browser on your device. No cloud sync or external servers.
            </p>
          </div>

          {/* Fingerprint / Biometric Unlock */}
          <div className="space-y-2" id="biometric-settings-section">
            <h3 className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Fingerprint Unlock
            </h3>

            <div className="p-3.5 bg-stone-950 border border-stone-800 rounded-xl space-y-2.5">
              <div className="flex items-start gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    settings.biometric?.enabled
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-stone-800 text-amber-400'
                  }`}
                >
                  <Fingerprint className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-200">
                      {settings.biometric?.enabled
                        ? 'Fingerprint Ready'
                        : 'Fast Biometric Unlock'}
                    </span>
                    {settings.biometric?.enabled && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5 leading-relaxed">
                    {settings.biometric?.enabled
                      ? `${
                          settings.biometric.mode === 'prf'
                            ? 'Hardware-backed biometric key'
                            : 'Device-verified biometric unlock'
                        }${
                          settings.biometric.linkedNoteIds.length > 0
                            ? ` · ${settings.biometric.linkedNoteIds.length} note${
                                settings.biometric.linkedNoteIds.length === 1 ? '' : 's'
                              } linked`
                            : ''
                        }${
                          settings.biometric.hasDefaultSecret ? ' · Default lock linked' : ''
                        }`
                      : 'Use your device fingerprint, Touch ID, Face ID, or Windows Hello to unlock notes faster.'}
                  </p>
                </div>
              </div>

              {biometricSupport && !biometricSupport.supported && !settings.biometric?.enabled && (
                <div className="p-2.5 bg-stone-900 border border-stone-800 rounded-lg flex items-start gap-2 text-[11px] text-stone-400">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>{biometricSupport.reason}</span>
                </div>
              )}

              {biometricSupport?.inIframe && (
                <p className="text-[11px] text-amber-400/90 leading-relaxed">
                  Tip: If your browser blocks fingerprint prompts inside this preview frame, open the app in a standalone tab on HTTPS.
                </p>
              )}

              {biometricError && (
                <p className="text-[11px] text-rose-400 font-medium leading-relaxed">
                  {biometricError}
                </p>
              )}

              {settings.biometric?.enabled ? (
                <div className="space-y-2.5 pt-2 border-t border-stone-800/80">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-stone-200">Auto-prompt on locked notes</p>
                      <p className="text-[10px] text-stone-500">
                        Scan immediately when opening a locked note
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.biometric.autoPrompt}
                      id="biometric-autoprompt-switch"
                      onClick={() => {
                        triggerHaptic('light');
                        if (!settings.biometric) return;
                        onUpdateSettings({
                          ...settings,
                          biometric: {
                            ...settings.biometric,
                            autoPrompt: !settings.biometric.autoPrompt,
                          },
                        });
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        settings.biometric.autoPrompt ? 'bg-amber-500' : 'bg-stone-700'
                      }`}
                    >
                      <span className="sr-only">Toggle auto-prompt fingerprint</span>
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                          settings.biometric.autoPrompt ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      id="test-fingerprint-btn"
                      disabled={isBiometricBusy}
                      onClick={handleTestFingerprint}
                      className="flex-1 py-1.5 px-2.5 bg-stone-800 hover:bg-stone-750 disabled:opacity-50 text-stone-200 text-xs font-medium rounded-lg border border-stone-700 transition-colors cursor-pointer"
                    >
                      {isBiometricBusy ? 'Scanning...' : 'Test Fingerprint'}
                    </button>
                    <button
                      type="button"
                      id="remove-fingerprint-btn"
                      disabled={isBiometricBusy}
                      onClick={handleDisableFingerprint}
                      className="py-1.5 px-2.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-stone-400 hover:text-stone-200 text-xs font-medium rounded-lg border border-stone-800 transition-colors cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-1 border-t border-stone-800/80">
                  <button
                    type="button"
                    id="enable-fingerprint-btn"
                    disabled={isBiometricBusy || (biometricSupport !== null && !biometricSupport.supported)}
                    onClick={handleEnableFingerprint}
                    className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-stone-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Fingerprint className={`w-4 h-4 ${isBiometricBusy ? 'animate-pulse' : ''}`} />
                    <span>{isBiometricBusy ? 'Waiting for sensor...' : 'Set Up Fingerprint'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Default Lock Configuration */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Default Lock
            </h3>

            <div className="p-3.5 bg-stone-950 border border-stone-800 rounded-xl space-y-2.5">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-stone-800 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-200">
                      {defaultLock
                        ? `${defaultLock.lockType.toUpperCase()} Lock`
                        : 'No default lock'}
                    </span>
                    {defaultLock && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-medium">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    {defaultLock
                      ? 'Used for instant 1-tap note locking'
                      : 'Set a default PIN, pattern, or password to lock notes quickly'}
                  </p>
                  {defaultLock?.hint && (
                    <p className="text-[11px] text-stone-500 mt-1">
                      Hint: {defaultLock.hint}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-stone-800/80">
                <button
                  type="button"
                  id="configure-default-lock-btn"
                  onClick={() => setIsSettingDefaultLock(true)}
                  className="flex-1 py-1.5 px-2.5 bg-stone-800 hover:bg-stone-750 text-stone-200 text-xs font-medium rounded-lg border border-stone-700 transition-colors text-center"
                >
                  {defaultLock ? 'Change Default Lock' : 'Set Default Lock'}
                </button>

                {defaultLock && (
                  <button
                    type="button"
                    id="remove-default-lock-btn"
                    onClick={handleRemoveDefaultLock}
                    className="py-1.5 px-2.5 bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 text-xs font-medium rounded-lg border border-stone-800 transition-colors"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Passcode Recovery (Security Question) */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Passcode Recovery
            </h3>

            <div className="p-3.5 bg-stone-950 border border-stone-800 rounded-xl space-y-2.5">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-stone-800 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-200">
                      Security Question
                    </span>
                    {activeSecurityQuestion && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400 mt-0.5 leading-relaxed">
                    {activeSecurityQuestion
                      ? `Q: "${activeSecurityQuestion.question}"`
                      : 'Set a security question to unlock notes or authorize deletions if you forget your password.'}
                  </p>
                </div>
              </div>

              {isEditingSecurityQuestion ? (
                <form
                  onSubmit={handleSaveSecurityQuestion}
                  className="pt-2.5 border-t border-stone-800 space-y-2.5"
                >
                  <div>
                    <label className="text-[11px] text-stone-400 block mb-1">
                      Select Question
                    </label>
                    <select
                      id="settings-sq-dropdown"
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
                        id="settings-custom-sq-input"
                        value={customQuestion}
                        onChange={(e) => setCustomQuestion(e.target.value)}
                        placeholder="Type custom question"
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
                        id="settings-sq-answer-input"
                        value={securityAnswer}
                        onChange={(e) => setSecurityAnswer(e.target.value)}
                        placeholder="Your answer (case-insensitive)"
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

                  {securityQuestionError && (
                    <p className="text-xs text-rose-400 font-medium">
                      {securityQuestionError}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingSecurityQuestion(false);
                        setSecurityQuestionError(null);
                      }}
                      className="flex-1 py-1.5 px-2 bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 text-xs font-medium rounded-lg border border-stone-800 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      id="save-settings-sq-btn"
                      className="flex-1 py-1.5 px-2 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 text-xs font-semibold rounded-lg transition-colors"
                    >
                      Save Question
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-2 pt-1 border-t border-stone-800/80">
                  <button
                    type="button"
                    id="configure-security-question-btn"
                    onClick={() => {
                      setIsEditingSecurityQuestion(true);
                      setSecurityQuestionError(null);
                    }}
                    className="flex-1 py-1.5 px-2.5 bg-stone-800 hover:bg-stone-750 text-stone-200 text-xs font-medium rounded-lg border border-stone-700 transition-colors text-center"
                  >
                    {activeSecurityQuestion
                      ? 'Edit Security Question'
                      : 'Set Security Question'}
                  </button>

                  {activeSecurityQuestion && (
                    <button
                      type="button"
                      id="remove-security-question-btn"
                      onClick={handleRemoveSecurityQuestion}
                      className="py-1.5 px-2.5 bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 text-xs font-medium rounded-lg border border-stone-800 transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Auto-Lock Controls */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Auto-Lock
            </h3>

            {/* Auto Lock Timer */}
            <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-stone-400" />
                <span className="text-xs text-stone-200">Auto-lock timer</span>
              </div>
              <select
                value={settings.autoLockMinutes}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    autoLockMinutes: Number(e.target.value),
                  })
                }
                className="bg-stone-900 border border-stone-700 rounded-lg px-2 py-1 text-xs text-stone-300 focus:outline-none"
              >
                <option value={1}>1 minute</option>
                <option value={5}>5 minutes</option>
                <option value={15}>15 minutes</option>
                <option value={-1}>Never</option>
              </select>
            </div>

            {/* Lock on Tab Switch */}
            <div className="p-3 bg-stone-950 border border-stone-800 rounded-xl flex items-center justify-between">
              <div>
                <p className="text-xs text-stone-200">Lock on tab change</p>
                <p className="text-[11px] text-stone-500">Lock when switching apps or tabs</p>
              </div>
              <input
                type="checkbox"
                checked={settings.lockOnVisibilityHidden}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    lockOnVisibilityHidden: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
              />
            </div>

            {/* Lock All Now Button */}
            <button
              type="button"
              id="settings-lock-all-button"
              onClick={() => {
                triggerHaptic('light');
                onLockAllSession();
                showFeedback('All notes locked');
              }}
              className="w-full py-2 bg-stone-800 hover:bg-stone-750 text-stone-200 text-xs font-medium rounded-lg border border-stone-700 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Lock all active notes</span>
            </button>
          </div>

          {/* Backup & Restore */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-stone-400 uppercase tracking-wider">
              Backup
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="export-backup-button"
                onClick={handleExportBackup}
                className="p-2.5 bg-stone-950 hover:bg-stone-850 border border-stone-800 rounded-xl text-left flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-stone-400" />
                <div>
                  <p className="text-xs font-medium text-stone-200">Export</p>
                  <p className="text-[10px] text-stone-500">JSON file</p>
                </div>
              </button>

              <button
                type="button"
                id="import-backup-button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 bg-stone-950 hover:bg-stone-850 border border-stone-800 rounded-xl text-left flex items-center gap-2 transition-colors"
              >
                <Upload className="w-4 h-4 text-stone-400" />
                <div>
                  <p className="text-xs font-medium text-stone-200">Import</p>
                  <p className="text-[10px] text-stone-500">Restore JSON</p>
                </div>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sub-modal to Set/Change Default Lock */}
      {isSettingDefaultLock && (
        <LockModal
          isOpen={isSettingDefaultLock}
          mode="set_default_lock"
          defaultLock={defaultLock}
          defaultSecurityQuestion={settings.defaultSecurityQuestion}
          onClose={() => setIsSettingDefaultLock(false)}
          onApplyLock={async () => {}}
          onSaveDefaultLock={handleSaveDefaultLock}
        />
      )}
    </>
  );
};
