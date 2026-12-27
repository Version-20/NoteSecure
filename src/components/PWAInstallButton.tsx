import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        id="pwa-install-button"
        onClick={install}
        className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-amber-400 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
        title="Install NoteSecure as a standalone offline app"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          id="pwa-ios-install-button"
          onClick={() => setShowIOSGuide(true)}
          className="h-9 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          title="Install NoteSecure on iPhone or iPad"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
          >
            <div className="relative w-full max-w-sm bg-stone-900 border border-stone-800 rounded-2xl p-5 text-stone-100 space-y-3 shadow-2xl">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="absolute top-3.5 right-3.5 w-8 h-8 rounded-lg bg-stone-800 text-stone-400 hover:text-stone-200 flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2">
                <Share className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold">Install NoteSecure</h3>
              </div>

              <p className="text-xs text-stone-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
                3. Open NoteSecure from your home screen to run offline without a browser bar.
              </p>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
