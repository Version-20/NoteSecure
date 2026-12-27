import React, { useEffect, useState } from 'react';
import { Delete, Check } from 'lucide-react';
import { triggerHaptic } from '../utils/crypto';

interface PinPadProps {
  pinLength?: number;
  onComplete: (pin: string) => void;
  error?: string | null;
  disabled?: boolean;
  autoSubmit?: boolean;
}

export const PinPad: React.FC<PinPadProps> = ({
  pinLength = 4,
  onComplete,
  error,
  disabled = false,
  autoSubmit = true,
}) => {
  const [digits, setDigits] = useState<string>('');
  const [shake, setShake] = useState<boolean>(false);

  useEffect(() => {
    if (error) {
      setShake(true);
      triggerHaptic('error');
      const timer = setTimeout(() => {
        setShake(false);
        setDigits('');
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const handleDigit = (digit: string) => {
    if (disabled || digits.length >= 8) return;
    triggerHaptic('light');

    const nextDigits = digits + digit;
    setDigits(nextDigits);

    if (autoSubmit && nextDigits.length === pinLength) {
      onComplete(nextDigits);
    }
  };

  const handleBackspace = () => {
    if (disabled || digits.length === 0) return;
    triggerHaptic('light');
    setDigits((prev) => prev.slice(0, -1));
  };

  const handleManualSubmit = () => {
    if (digits.length >= 4) {
      onComplete(digits);
    }
  };

  return (
    <div className="flex flex-col items-center w-full max-w-xs mx-auto select-none">
      {/* Indicator dots */}
      <div
        className={`flex items-center justify-center gap-3 my-3 ${
          shake ? 'animate-[shake_0.4s_ease-in-out]' : ''
        }`}
      >
        {Array.from({ length: pinLength }).map((_, i) => {
          const isFilled = i < digits.length;
          return (
            <div
              key={i}
              className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                isFilled
                  ? error
                    ? 'bg-rose-500 scale-110'
                    : 'bg-amber-400 scale-110'
                  : 'border border-stone-600 bg-stone-800/60'
              }`}
            />
          );
        })}
      </div>

      {error && (
        <p className="text-xs font-medium text-rose-400 mb-2.5 text-center">
          {error}
        </p>
      )}

      {/* Numeric Keypad */}
      <div className="grid grid-cols-3 gap-2 w-full">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
          <button
            key={num}
            type="button"
            id={`pin-button-${num}`}
            disabled={disabled}
            onClick={() => handleDigit(num)}
            className="h-12 rounded-xl bg-stone-800 hover:bg-stone-700 active:bg-stone-600 text-stone-100 text-lg font-medium flex items-center justify-center transition-colors border border-stone-700/50"
          >
            {num}
          </button>
        ))}

        {/* Backspace */}
        <button
          type="button"
          id="pin-button-backspace"
          disabled={disabled || digits.length === 0}
          onClick={handleBackspace}
          className="h-12 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 disabled:opacity-20 disabled:pointer-events-none flex items-center justify-center transition-colors border border-stone-800"
          aria-label="Delete digit"
        >
          <Delete className="w-5 h-5" />
        </button>

        {/* Digit 0 */}
        <button
          type="button"
          id="pin-button-0"
          disabled={disabled}
          onClick={() => handleDigit('0')}
          className="h-12 rounded-xl bg-stone-800 hover:bg-stone-700 active:bg-stone-600 text-stone-100 text-lg font-medium flex items-center justify-center transition-colors border border-stone-700/50"
        >
          0
        </button>

        {/* Submit or Clear */}
        {!autoSubmit || digits.length > pinLength ? (
          <button
            type="button"
            id="pin-button-submit"
            disabled={disabled || digits.length < 4}
            onClick={handleManualSubmit}
            className="h-12 rounded-xl bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-stone-950 text-sm font-semibold flex items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none"
            aria-label="Confirm PIN"
          >
            <Check className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            id="pin-button-clear"
            disabled={disabled || digits.length === 0}
            onClick={() => setDigits('')}
            className="h-12 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 disabled:opacity-20 disabled:pointer-events-none text-xs font-medium flex items-center justify-center transition-colors border border-stone-800"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
};
