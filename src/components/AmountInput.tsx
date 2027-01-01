import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { parseNumericInput, roundMoney, toBanglaDigits } from '../utils/format';

interface AmountInputProps {
  value: string | number;
  onChange: (nextValue: string) => void;
  step?: number;
  min?: number;
  max?: number;
  placeholder?: string;
  required?: boolean;
  className?: string;
  inputClassName?: string;
  quickAdds?: number[];
  quickPresets?: number[];
  compact?: boolean;
  ariaLabel?: string;
}

export const AmountInput: React.FC<AmountInputProps> = ({
  value,
  onChange,
  step = 10,
  min = 0,
  max,
  placeholder = '0',
  required = false,
  className = '',
  inputClassName = '',
  quickAdds,
  quickPresets,
  compact = false,
  ariaLabel = 'টাকার পরিমাণ',
}) => {
  const clamp = (n: number) => {
    let val = roundMoney(n);
    if (min !== undefined && val < min) val = min;
    if (max !== undefined && val > max) val = max;
    return val;
  };

  const adjust = (delta: number) => {
    const current = parseNumericInput(value);
    const next = clamp(current + delta);
    onChange(String(next));
  };

  const setPreset = (preset: number) => {
    onChange(String(clamp(preset)));
  };

  const currentNum = parseNumericInput(value);
  const canDecrement = min === undefined || currentNum > min;
  const canIncrement = max === undefined || currentNum < max;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-stretch gap-1.5">
        <button
          type="button"
          onClick={() => adjust(-step)}
          disabled={!canDecrement}
          aria-label={`${toBanglaDigits(step)} টাকা কমান`}
          title={`−${toBanglaDigits(step)} টাকা`}
          className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 ${
            compact ? 'h-9 w-9' : 'h-10 w-10'
          }`}
        >
          <Minus className="h-4 w-4" />
        </button>

        <input
          type="text"
          inputMode="decimal"
          required={required}
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          placeholder={placeholder}
          className={`min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-center font-semibold tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white ${
            compact ? 'h-9 text-sm' : 'h-10 text-sm'
          } ${inputClassName}`}
        />

        <button
          type="button"
          onClick={() => adjust(step)}
          disabled={!canIncrement}
          aria-label={`${toBanglaDigits(step)} টাকা বাড়ান`}
          title={`+${toBanglaDigits(step)} টাকা`}
          className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-emerald-600/40 bg-emerald-50 text-emerald-800 transition hover:bg-emerald-100 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 ${
            compact ? 'h-9 w-9' : 'h-10 w-10'
          }`}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {quickAdds && quickAdds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickAdds.map((delta) => (
            <button
              key={delta}
              type="button"
              onClick={() => adjust(delta)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-emerald-700 dark:hover:text-emerald-300"
            >
              {delta > 0 ? `+৳${toBanglaDigits(delta)}` : `−৳${toBanglaDigits(Math.abs(delta))}`}
            </button>
          ))}
        </div>
      )}

      {quickPresets && quickPresets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickPresets.map((preset) => {
            const active = currentNum === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setPreset(preset)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
                  active
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                }`}
              >
                ৳{toBanglaDigits(preset)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
