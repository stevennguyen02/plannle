import React, { useState, useRef, useEffect } from 'react';

interface ScrubNumberInputProps {
  /** Value in display units (null when unset/placeholder) */
  value: number | null;
  /** Fallback value used as starting point when scrubbing from null */
  fallbackValue?: number;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  placeholder?: string;
  allowEmpty?: boolean;
  className?: string;
  onChange: (value: number | null) => void;
  onCommit?: (value: number | null) => void;
}

export const ScrubNumberInput: React.FC<ScrubNumberInputProps> = ({
  value,
  fallbackValue = 1,
  unit,
  min = 0.01,
  max = 10000,
  step = 0.1,
  decimals = 2,
  placeholder = 'Default',
  allowEmpty = false,
  className = '',
  onChange,
  onCommit,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [scrubbing, setScrubbing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const round = (v: number) => Number(v.toFixed(decimals));

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const startEditing = () => {
    setDraft(value !== null ? String(round(value)) : '');
    setEditing(true);
  };

  const finishEditing = (commit: boolean) => {
    setEditing(false);
    if (!commit) return;

    const trimmed = draft.trim();
    if (!trimmed) {
      if (allowEmpty) {
        onChange(null);
        onCommit?.(null);
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const next = round(clamp(parsed));
    onChange(next);
    onCommit?.(next);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (editing || e.button !== 0) return;
    e.preventDefault();

    const startX = e.clientX;
    const baseVal = value ?? fallbackValue;
    let moved = false;
    let latestVal = baseVal;

    const handleMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) >= 3) {
        moved = true;
        setScrubbing(true);
        document.body.style.cursor = 'ew-resize';
      }
      if (moved) {
        const fine = ev.shiftKey ? 0.2 : 1;
        const delta = (dx / 6) * step * fine;
        latestVal = round(clamp(baseVal + delta));
        onChange(latestVal);
      }
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      document.body.style.cursor = '';
      setScrubbing(false);

      if (!moved) {
        startEditing();
      } else {
        onCommit?.(latestVal);
      }
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const displayText = value !== null ? String(round(value)) : placeholder;

  return (
    <div
      onMouseDown={handleMouseDown}
      title="Drag left/right to adjust, or click to type"
      className={`inline-flex items-center justify-between gap-1.5 bg-zinc-950 border rounded-lg px-2 py-1 text-xs font-mono transition-colors ${
        editing || scrubbing
          ? 'border-sky-500 text-zinc-100'
          : 'border-zinc-800 hover:border-zinc-700 text-zinc-200 cursor-ew-resize'
      } ${className}`}
    >
      {editing ? (
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => finishEditing(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              finishEditing(true);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              finishEditing(false);
            }
          }}
          className="w-full min-w-0 bg-transparent text-zinc-100 focus:outline-none text-xs font-mono"
        />
      ) : (
        <span
          className={`truncate select-none ${
            value === null ? 'text-zinc-500' : 'text-zinc-100'
          }`}
        >
          {displayText}
        </span>
      )}
      <span className="text-[11px] text-zinc-500 shrink-0 select-none">
        {unit}
      </span>
    </div>
  );
};
