import React, { useState, useRef, useEffect, useCallback } from 'react';
import { triggerHaptic } from '../utils/crypto';
import { RotateCcw } from 'lucide-react';

interface PatternLockProps {
  onComplete: (pattern: number[]) => void;
  error?: string | null;
  disabled?: boolean;
  gridSize?: number; // default 3 (3x3 = 9 dots)
  minDots?: number;
}

interface Point {
  x: number;
  y: number;
}

export const PatternLock: React.FC<PatternLockProps> = ({
  onComplete,
  error,
  disabled = false,
  gridSize = 3,
  minDots = 4,
}) => {
  const totalDots = gridSize * gridSize;
  const [selectedDots, setSelectedDots] = useState<number[]>([]);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [currentPos, setCurrentPos] = useState<Point | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const dotElementsRef = useRef<(HTMLDivElement | null)[]>([]);

  // Clear states when external error changes
  useEffect(() => {
    if (error) {
      setLocalError(error);
      triggerHaptic('error');
    }
  }, [error]);

  const getDotCenter = useCallback((index: number): Point | null => {
    const dot = dotElementsRef.current[index];
    const container = containerRef.current;
    if (!dot || !container) return null;

    const dotRect = dot.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();

    return {
      x: dotRect.left + dotRect.width / 2 - containerRect.left,
      y: dotRect.top + dotRect.height / 2 - containerRect.top,
    };
  }, []);

  const checkCollision = useCallback(
    (clientX: number, clientY: number): number | null => {
      for (let i = 0; i < totalDots; i++) {
        const dot = dotElementsRef.current[i];
        if (!dot) continue;
        const rect = dot.getBoundingClientRect();
        // Give comfortable hit area radius
        const radius = rect.width * 0.85;
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const dist = Math.hypot(clientX - centerX, clientY - centerY);

        if (dist <= radius) {
          return i;
        }
      }
      return null;
    },
    [totalDots]
  );

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    setLocalError(null);
    const hit = checkCollision(e.clientX, e.clientY);
    setIsDrawing(true);
    if (hit !== null) {
      setSelectedDots([hit]);
      triggerHaptic('light');
    } else {
      setSelectedDots([]);
    }

    if (containerRef.current) {
      const containerRect = containerRef.current.getBoundingClientRect();
      setCurrentPos({
        x: e.clientX - containerRect.left,
        y: e.clientY - containerRect.top,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDrawing || disabled) return;

    if (containerRef.current) {
      const containerRect = containerRef.current.getBoundingClientRect();
      setCurrentPos({
        x: e.clientX - containerRect.left,
        y: e.clientY - containerRect.top,
      });
    }

    const hit = checkCollision(e.clientX, e.clientY);
    if (hit !== null && !selectedDots.includes(hit)) {
      setSelectedDots((prev) => [...prev, hit]);
      triggerHaptic('light');
    }
  };

  const finishPattern = useCallback(() => {
    if (!isDrawing) return;
    setIsDrawing(false);
    setCurrentPos(null);

    if (selectedDots.length === 0) return;

    if (selectedDots.length < minDots) {
      setLocalError(`Connect at least ${minDots} dots`);
      triggerHaptic('error');
      setTimeout(() => {
        setSelectedDots([]);
        setLocalError(null);
      }, 1000);
      return;
    }

    onComplete(selectedDots);
  }, [isDrawing, selectedDots, minDots, onComplete]);

  const handlePointerUp = () => {
    finishPattern();
  };

  const handleReset = () => {
    setSelectedDots([]);
    setLocalError(null);
    setIsDrawing(false);
    setCurrentPos(null);
  };

  const isErrorState = Boolean(error || localError);

  return (
    <div className="flex flex-col items-center select-none touch-none w-full max-w-xs mx-auto">
      {/* Dynamic Status / Error banner */}
      <div className="h-6 mb-3 text-center">
        {isErrorState ? (
          <p className="text-xs font-semibold text-rose-500 animate-bounce">
            {error || localError}
          </p>
        ) : (
          <p className="text-xs text-stone-500">
            {selectedDots.length > 0
              ? `${selectedDots.length} dots connected`
              : `Draw a pattern of ${minDots}+ dots`}
          </p>
        )}
      </div>

      {/* Pattern interactive board */}
      <div
        ref={containerRef}
        id="pattern-grid-container"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`relative w-64 h-64 bg-stone-900 rounded-3xl p-6 flex flex-col justify-between items-center shadow-inner border transition-colors ${
          isErrorState
            ? 'border-rose-500 shadow-rose-950/40'
            : selectedDots.length > 0
            ? 'border-amber-500/50 shadow-amber-950/20'
            : 'border-stone-800'
        }`}
      >
        {/* SVG Drawing Layer for Lines */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
          {selectedDots.map((dotIdx, i) => {
            if (i === 0) return null;
            const prevIdx = selectedDots[i - 1];
            const p1 = getDotCenter(prevIdx);
            const p2 = getDotCenter(dotIdx);
            if (!p1 || !p2) return null;

            return (
              <line
                key={`line-${prevIdx}-${dotIdx}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={isErrorState ? '#f43f5e' : '#f59e0b'}
                strokeWidth="4"
                strokeLinecap="round"
                className="transition-all duration-75"
              />
            );
          })}

          {/* Active trailing line to cursor/finger */}
          {isDrawing && selectedDots.length > 0 && currentPos && (
            (() => {
              const lastDot = selectedDots[selectedDots.length - 1];
              const pLast = getDotCenter(lastDot);
              if (!pLast) return null;
              return (
                <line
                  x1={pLast.x}
                  y1={pLast.y}
                  x2={currentPos.x}
                  y2={currentPos.y}
                  stroke={isErrorState ? '#f43f5e' : '#f59e0b'}
                  strokeWidth="3"
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                  opacity="0.8"
                />
              );
            })()
          )}
        </svg>

        {/* 3x3 Dot Matrix */}
        <div className="grid grid-cols-3 gap-6 w-full h-full z-20 place-items-center">
          {Array.from({ length: totalDots }).map((_, index) => {
            const isSelected = selectedDots.includes(index);
            const isLast = selectedDots[selectedDots.length - 1] === index;

            return (
              <div
                key={index}
                ref={(el) => {
                  dotElementsRef.current[index] = el;
                }}
                id={`pattern-dot-${index}`}
                className="relative flex items-center justify-center w-12 h-12 rounded-full cursor-pointer"
              >
                {/* Outer halo */}
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 ${
                    isSelected
                      ? isErrorState
                        ? 'bg-rose-500/25 ring-2 ring-rose-500 scale-110'
                        : 'bg-amber-500/25 ring-2 ring-amber-400 scale-110'
                      : 'bg-stone-800/80 hover:bg-stone-800'
                  }`}
                >
                  {/* Inner center dot */}
                  <div
                    className={`w-3.5 h-3.5 rounded-full transition-transform duration-150 ${
                      isSelected
                        ? isErrorState
                          ? 'bg-rose-500 scale-125'
                          : 'bg-amber-400 scale-125'
                        : 'bg-stone-400'
                    } ${isLast && isDrawing ? 'animate-pulse' : ''}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Clear/Reset button */}
      {selectedDots.length > 0 && (
        <button
          type="button"
          id="pattern-reset-button"
          onClick={handleReset}
          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-stone-400 hover:text-stone-200 bg-stone-800/70 hover:bg-stone-800 rounded-full transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Clear Pattern
        </button>
      )}
    </div>
  );
};
