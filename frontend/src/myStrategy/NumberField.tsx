import { useState } from 'react';

interface Props {
  id: string;
  label: string;
  value: number | null;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
}

function toText(v: number | null): string {
  return v === null || Number.isNaN(v) ? '' : String(v);
}

/** 數字輸入：打到一半（空白、小數點）不會被改掉；空白時回報 NaN，由驗證提示「請輸入」。 */
export function NumberField({ id, label, value, onChange, min, max, step, unit, invalid, describedBy, disabled }: Props) {
  const [text, setText] = useState(toText(value));
  const parsed = text.trim() === '' ? NaN : Number(text);
  const current = value === null ? NaN : value;
  // 外部（載入策略、按重設）改了值時，同步顯示；使用者自己輸入的不會被覆蓋
  if (!Object.is(parsed, current)) setText(toText(value));
  return (
    <span className="ms-number">
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={text}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value.trim() === '' ? NaN : Number(e.target.value));
        }}
      />
      {unit && <span className="ms-unit">{unit}</span>}
    </span>
  );
}
