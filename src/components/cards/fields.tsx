/** Kontrol bergaya Fluent untuk kartu input (PRD 9.5). */
import { useId, type KeyboardEvent, type RefObject } from "react";
import { motion } from "framer-motion";

interface FieldShellProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  as?: "label" | "fieldset";
}

export function FieldShell({ id, label, error, hint, children, as = "label" }: FieldShellProps) {
  const body = (
    <>
      {children}
      {error ? (
        <span className="field-error" id={`${id}-msg`} role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint" id={`${id}-msg`}>
          {hint}
        </span>
      ) : null}
    </>
  );
  if (as === "fieldset") {
    return (
      <fieldset className="field" aria-describedby={`${id}-msg`}>
        <legend className="field-label">{label}</legend>
        {body}
      </fieldset>
    );
  }
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {body}
    </div>
  );
}

interface SegmentedProps {
  label: string;
  value: string;
  options: { value: string; label: string; hint?: string }[];
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLButtonElement | null>;
}

/** Segmented control: panah kiri/kanan berpindah pilihan, Enter diteruskan ke kartu (Proses). */
export function Segmented({ label, value, options, onChange, inputRef }: SegmentedProps) {
  const id = useId();
  const selected = options.find((o) => o.value === value);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length];
    onChange(next.value);
    const group = e.currentTarget;
    requestAnimationFrame(() => group.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
  };
  return (
    <FieldShell id={id} label={label} hint={selected?.hint} as="fieldset">
      <div className="segmented" role="radiogroup" aria-label={label} onKeyDown={onKey}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              ref={active ? inputRef : undefined}
              className="segment"
              onClick={() => onChange(o.value)}
            >
              {active && (
                <motion.span
                  layoutId={`seg-${id}`}
                  className="segment-pill"
                  transition={{ type: "spring", stiffness: 500, damping: 36 }}
                />
              )}
              <span className="segment-label">{o.label}</span>
            </button>
          );
        })}
      </div>
    </FieldShell>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  password?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function TextField({ label, value, onChange, error, placeholder, password, inputRef }: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error}>
      <input
        id={id}
        ref={inputRef}
        className="text-input"
        type={password ? "password" : "text"}
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={`${id}-msg`}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
    </FieldShell>
  );
}

interface NumberFieldProps {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  error?: string;
  min: number;
  max?: number;
  suffix?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function NumberField({ label, value, onChange, error, min, max, suffix, inputRef }: NumberFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} error={error}>
      <div className="number-input">
        <input
          id={id}
          ref={inputRef}
          className="text-input"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          aria-invalid={!!error}
          aria-describedby={`${id}-msg`}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="number-suffix">{suffix}</span>}
      </div>
    </FieldShell>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (n: number) => string;
  onChange: (value: number) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function Slider({ label, value, min, max, step, format, onChange, inputRef }: SliderProps) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="field">
      <div className="field-row">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        <span className="field-value">{format(value)}</span>
      </div>
      <input
        id={id}
        ref={inputRef}
        className="slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--pct": `${pct}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

interface ColorProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

export function ColorSwatches({ label, value, options, onChange }: ColorProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} as="fieldset">
      <div className="swatches" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            aria-label={o.label}
            title={o.label}
            className="swatch"
            style={{ background: o.value }}
            onClick={() => onChange(o.value)}
          />
        ))}
      </div>
    </FieldShell>
  );
}
