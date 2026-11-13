/**
 * Admin UI primitives.
 *
 * Deliberately a small, boring kit: 44px controls, 16px card radius, one
 * status colour per state, 160ms fades only. Kid components live elsewhere.
 */
import type { ComponentChildren } from 'preact';
import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { Check, ChevronDown, Copy, Search, X } from 'lucide-preact';
import { accentFor, clamp, cls, initials } from './utils';

/* ------------------------------------------------------------------ buttons */

export type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'mint' | 'ink' | 'soft';
export type BtnSize = 'sm' | 'md' | 'lg';

export interface BtnProps {
  children?: ComponentChildren;
  variant?: BtnVariant;
  size?: BtnSize;
  block?: boolean;
  icon?: ComponentChildren;
  trailing?: ComponentChildren;
  loading?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  title?: string;
  class?: string;
  onClick?: (event: MouseEvent) => void;
  'aria-label'?: string;
  'aria-expanded'?: boolean;
  'aria-pressed'?: boolean;
  'aria-controls'?: string;
}

export function Btn({
  children,
  variant = 'secondary',
  size = 'md',
  block,
  icon,
  trailing,
  loading,
  disabled,
  type = 'button',
  title,
  class: className,
  onClick,
  ...aria
}: BtnProps) {
  return (
    <button
      type={type}
      class={cls('wc-btn', `wc-btn--${variant}`, `wc-btn--${size}`, block && 'wc-btn--block', loading && 'is-loading', className)}
      disabled={disabled || loading}
      title={title}
      onClick={onClick}
      {...aria}
    >
      {loading ? <span class="wc-btn__dots" aria-hidden="true"><i /><i /><i /></span> : icon ? <span class="wc-btn__icon">{icon}</span> : null}
      {children ? <span class="wc-btn__label">{children}</span> : null}
      {trailing ? <span class="wc-btn__icon wc-btn__icon--trailing">{trailing}</span> : null}
    </button>
  );
}

export interface IconBtnProps {
  label: string;
  children: ComponentChildren;
  onClick?: (event: MouseEvent) => void;
  active?: boolean;
  disabled?: boolean;
  class?: string;
}

export function IconBtn({ label, children, onClick, active, disabled, class: className }: IconBtnProps) {
  return (
    <button
      type="button"
      class={cls('wc-iconbtn', active && 'is-active', className)}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------- badges */

export type Tone = 'neutral' | 'mint' | 'amber' | 'red' | 'violet' | 'gold' | 'blue' | 'ink';

export function Badge({
  children,
  tone = 'neutral',
  dot,
  icon
}: {
  children: ComponentChildren;
  tone?: Tone;
  dot?: boolean;
  icon?: ComponentChildren;
}) {
  return (
    <span class={cls('wc-badge', `wc-badge--${tone}`)}>
      {dot ? <i class="wc-badge__dot" aria-hidden="true" /> : null}
      {icon ? <span class="wc-badge__icon">{icon}</span> : null}
      {children}
    </span>
  );
}

export function StatusDot({ tone = 'neutral', pulse }: { tone?: Tone; pulse?: boolean }) {
  return <i class={cls('wc-dot', `wc-dot--${tone}`, pulse && 'is-pulse')} aria-hidden="true" />;
}

/* ------------------------------------------------------------------ avatars */

export function Avatar({
  name,
  color,
  size = 36,
  square,
  title
}: {
  name: string;
  color?: string;
  size?: number;
  square?: boolean;
  title?: string;
}) {
  const background = color || accentFor(name);
  return (
    <span
      class={cls('wc-avatar', square && 'wc-avatar--square')}
      style={{ width: `${size}px`, height: `${size}px`, background, fontSize: `${Math.max(11, size * 0.36)}px` }}
      title={title ?? name}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/* ------------------------------------------------------------------- inputs */

export function Field({
  label,
  hint,
  error,
  required,
  children,
  class: className
}: {
  label?: string;
  hint?: ComponentChildren;
  error?: string | null;
  required?: boolean;
  children: ComponentChildren;
  class?: string;
}) {
  return (
    <label class={cls('wc-field', className)}>
      {label ? (
        <span class="wc-field__label">
          {label}
          {required ? <span class="wc-field__req"> required</span> : null}
        </span>
      ) : null}
      {children}
      {error ? <span class="wc-field__error">{error}</span> : hint ? <span class="wc-field__hint">{hint}</span> : null}
    </label>
  );
}

export interface TextFieldProps {
  label?: string;
  hint?: ComponentChildren;
  error?: string | null;
  value: string;
  onInput: (value: string) => void;
  placeholder?: string;
  type?: 'text' | 'password' | 'number' | 'email' | 'url' | 'search' | 'tel' | 'time' | 'date' | 'datetime-local';
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'search' | 'url' | 'email';
  autoFocus?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  required?: boolean;
  monospace?: boolean;
  prefix?: ComponentChildren;
  suffix?: ComponentChildren;
  class?: string;
  name?: string;
  onKeyDown?: (event: KeyboardEvent) => void;
}

export function TextField({
  label,
  hint,
  error,
  value,
  onInput,
  placeholder,
  type = 'text',
  inputMode,
  autoFocus,
  maxLength,
  min,
  max,
  disabled,
  required,
  monospace,
  prefix,
  suffix,
  class: className,
  name,
  onKeyDown
}: TextFieldProps) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} required={required} class={className}>
      <span class={cls('wc-inputwrap', Boolean(prefix) && 'has-prefix', Boolean(suffix) && 'has-suffix')}>
        {prefix ? <span class="wc-inputwrap__affix">{prefix}</span> : null}
        <input
          id={id}
          name={name}
          class={cls('wc-input', monospace && 'wc-mono')}
          type={type}
          value={value}
          placeholder={placeholder}
          inputMode={inputMode}
          autofocus={autoFocus}
          maxLength={maxLength}
          min={min}
          max={max}
          disabled={disabled}
          required={required}
          onInput={(event) => onInput((event.target as HTMLInputElement).value)}
          onKeyDown={onKeyDown}
        />
        {suffix ? <span class="wc-inputwrap__affix wc-inputwrap__affix--end">{suffix}</span> : null}
      </span>
    </Field>
  );
}

export interface TextAreaProps {
  label?: string;
  hint?: ComponentChildren;
  error?: string | null;
  value: string;
  onInput: (value: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
  monospace?: boolean;
  class?: string;
  autoFocus?: boolean;
}

export function TextArea({
  label,
  hint,
  error,
  value,
  onInput,
  placeholder,
  rows = 3,
  maxLength,
  disabled,
  monospace,
  class: className,
  autoFocus
}: TextAreaProps) {
  return (
    <Field label={label} hint={hint} error={error} class={className}>
      <textarea
        class={cls('wc-input', 'wc-textarea', monospace && 'wc-mono')}
        value={value}
        rows={rows}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        autofocus={autoFocus}
        onInput={(event) => onInput((event.target as HTMLTextAreaElement).value)}
      />
    </Field>
  );
}

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export function Select<T extends string = string>({
  label,
  hint,
  value,
  onChange,
  options,
  disabled,
  class: className
}: {
  label?: string;
  hint?: ComponentChildren;
  value: T;
  onChange: (value: T) => void;
  options: Array<SelectOption<T>>;
  disabled?: boolean;
  class?: string;
}) {
  return (
    <Field label={label} hint={hint} class={className}>
      <span class="wc-selectwrap">
        <select
          class="wc-input wc-select"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange((event.target as HTMLSelectElement).value as T)}
        >
          {options.map((option) => (
            <option value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} class="wc-selectwrap__chev" aria-hidden="true" />
      </span>
    </Field>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 9999,
  step = 1,
  label,
  hint,
  suffix,
  size = 'md',
  disabled,
  allowNegative
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  hint?: ComponentChildren;
  suffix?: ComponentChildren;
  size?: 'sm' | 'md';
  disabled?: boolean;
  allowNegative?: boolean;
}) {
  const set = (next: number) => onChange(clamp(Math.round(next), min, max));
  const input = (
    <span class={cls('wc-stepper', `wc-stepper--${size}`, disabled && 'is-disabled')}>
      <button type="button" class="wc-stepper__btn" aria-label="Decrease" onClick={() => set(value - step)} disabled={disabled || value <= min}>
        −
      </button>
      <input
        class="wc-stepper__value wc-num"
        value={value}
        inputMode={allowNegative ? 'text' : 'numeric'}
        disabled={disabled}
        onInput={(event) => {
          const parsed = Number.parseInt((event.target as HTMLInputElement).value, 10);
          if (Number.isFinite(parsed)) set(parsed);
        }}
      />
      {suffix ? <span class="wc-stepper__suffix">{suffix}</span> : null}
      <button type="button" class="wc-stepper__btn" aria-label="Increase" onClick={() => set(value + step)} disabled={disabled || value >= max}>
        +
      </button>
    </span>
  );
  if (!label) return input;
  return (
    <Field label={label} hint={hint}>
      {input}
    </Field>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
  compact,
  id
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ComponentChildren;
  hint?: ComponentChildren;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
}) {
  const generated = useId();
  const inputId = id ?? generated;
  if (compact || !label) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === 'string' ? label : 'Toggle'}
        class={cls('wc-switch', checked && 'is-on')}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span class="wc-switch__knob" />
      </button>
    );
  }
  return (
    <div class={cls('wc-toggle', disabled && 'is-disabled')}>
      <div class="wc-toggle__text">
        <label class="wc-toggle__label" for={inputId}>
          {label}
        </label>
        {hint ? <p class="wc-toggle__hint">{hint}</p> : null}
      </div>
      <button
        id={inputId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === 'string' ? label : 'Toggle'}
        class={cls('wc-switch', checked && 'is-on')}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span class="wc-switch__knob" />
      </button>
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  badge?: number | string;
  icon?: ComponentChildren;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  block,
  ariaLabel
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  block?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div class={cls('wc-seg', `wc-seg--${size}`, block && 'wc-seg--block')} role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          type="button"
          role="tab"
          aria-selected={option.value === value}
          class={cls('wc-seg__item', option.value === value && 'is-active')}
          onClick={() => onChange(option.value)}
        >
          {option.icon ? <span class="wc-seg__icon">{option.icon}</span> : null}
          <span>{option.label}</span>
          {option.badge != null && Number(option.badge) > 0 ? <span class="wc-seg__badge wc-num">{option.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Chip({
  children,
  selected,
  onClick,
  tone = 'neutral',
  disabled,
  title
}: {
  children: ComponentChildren;
  selected?: boolean;
  onClick?: () => void;
  tone?: 'neutral' | 'mint' | 'amber' | 'red' | 'violet';
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      class={cls('wc-chip', `wc-chip--${tone}`, selected && 'is-selected')}
      aria-pressed={selected}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function SearchInput({
  value,
  onInput,
  placeholder = 'Search',
  class: className
}: {
  value: string;
  onInput: (value: string) => void;
  placeholder?: string;
  class?: string;
}) {
  return (
    <div class={cls('wc-search', className)}>
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onInput={(event) => onInput((event.target as HTMLInputElement).value)}
      />
      {value ? (
        <button type="button" class="wc-search__clear" aria-label="Clear search" onClick={() => onInput('')}>
          <X size={14} />
        </button>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------- layout */

export function Card({
  children,
  class: className,
  flush,
  as = 'section'
}: {
  children: ComponentChildren;
  class?: string;
  flush?: boolean;
  as?: 'section' | 'div' | 'article';
}) {
  const Tag = as;
  return <Tag class={cls('wc-card', flush && 'wc-card--flush', className)}>{children}</Tag>;
}

export function CardHead({
  title,
  subtitle,
  actions,
  icon
}: {
  title: ComponentChildren;
  subtitle?: ComponentChildren;
  actions?: ComponentChildren;
  icon?: ComponentChildren;
}) {
  return (
    <header class="wc-card__head">
      {icon ? <span class="wc-card__icon">{icon}</span> : null}
      <div class="wc-card__titles">
        <h2 class="wc-card__title">{title}</h2>
        {subtitle ? <p class="wc-card__sub">{subtitle}</p> : null}
      </div>
      {actions ? <div class="wc-card__actions">{actions}</div> : null}
    </header>
  );
}

export function EmptyState({
  emoji = '✓',
  title,
  body,
  action
}: {
  emoji?: ComponentChildren;
  title: string;
  body?: ComponentChildren;
  action?: ComponentChildren;
}) {
  return (
    <div class="wc-empty">
      <div class="wc-empty__emoji" aria-hidden="true">{emoji}</div>
      <h3 class="wc-empty__title">{title}</h3>
      {body ? <p class="wc-empty__body">{body}</p> : null}
      {action ? <div class="wc-empty__action">{action}</div> : null}
    </div>
  );
}

/** Visible, retryable load failure. Never replaced by sample data. */
export function LoadError({ what, message, onRetry }: { what: string; message: string; onRetry?: () => void }) {
  return (
    <div class="wc-note wc-note--error" role="alert" data-testid="load-error">
      <p>
        <strong>Could not load {what}.</strong> {message}
      </p>
      {onRetry ? (
        <Btn size="sm" onClick={onRetry}>
          Retry
        </Btn>
      ) : null}
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span class="wc-spinner" style={{ width: `${size}px`, height: `${size}px` }} aria-label="Loading" role="status" />;
}

export function Stat({
  label,
  value,
  sub,
  tone = 'neutral'
}: {
  label: string;
  value: ComponentChildren;
  sub?: ComponentChildren;
  tone?: Tone;
}) {
  return (
    <div class={cls('wc-stat', `wc-stat--${tone}`)}>
      <span class="wc-stat__label">{label}</span>
      <span class="wc-stat__value wc-num">{value}</span>
      {sub ? <span class="wc-stat__sub">{sub}</span> : null}
    </div>
  );
}

export function Meter({ value, max, tone = 'mint', label }: { value: number; max: number; tone?: Tone; label?: string }) {
  const pct = max > 0 ? clamp((value / max) * 100, 0, 100) : 0;
  return (
    <div class={cls('wc-meter', `wc-meter--${tone}`)} role="progressbar" aria-valuenow={value} aria-valuemax={max} aria-label={label}>
      <span class="wc-meter__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/* -------------------------------------------------------------------- sheet */

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 520,
  side = 'right',
  class: className,
  headerExtra
}: {
  open: boolean;
  onClose: () => void;
  title?: ComponentChildren;
  subtitle?: ComponentChildren;
  children: ComponentChildren;
  footer?: ComponentChildren;
  width?: number;
  side?: 'right' | 'center' | 'left';
  class?: string;
  headerExtra?: ComponentChildren;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  /* Keep the latest onClose in a ref. Callers pass inline arrows (new identity every render); if the effect
     depended on onClose it re-ran on EVERY parent re-render (every keystroke) and its focus step stole focus
     (it matched the header Close button first), dropping the mobile keyboard. The effect now runs once per open. */
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      const target =
        panel.querySelector<HTMLElement>('.wc-sheet__body input:not([type="hidden"]), .wc-sheet__body textarea, .wc-sheet__body select') ??
        panel.querySelector<HTMLElement>('button.wc-btn--primary') ??
        panel.querySelector<HTMLElement>('.wc-sheet__foot button');
      target?.focus();
    }, 40);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div class={cls('wc-sheet', `wc-sheet--${side}`, className)} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined}>
      <div class="wc-scrim" onClick={onClose} />
      <div class="wc-sheet__panel" ref={panelRef} style={side === 'center' ? { maxWidth: `${width}px` } : { width: `${width}px` }}>
        <header class="wc-sheet__head">
          <div class="wc-sheet__titles">
            {title ? <h2 class="wc-sheet__title" id={titleId}>{title}</h2> : null}
            {subtitle ? <p class="wc-sheet__sub">{subtitle}</p> : null}
          </div>
          {headerExtra}
          <IconBtn label="Close" onClick={onClose} class="wc-sheet__close">
            <X size={20} />
          </IconBtn>
        </header>
        <div class="wc-sheet__body">{children}</div>
        {footer ? <footer class="wc-sheet__foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function ConfirmSheet({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger,
  busy
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ComponentChildren;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      width={440}
      side="center"
      footer={
        <div class="wc-sheet__actions">
          <Btn variant="ghost" onClick={onClose}>{cancelLabel}</Btn>
          <Btn variant={danger ? 'danger' : 'ink'} onClick={onConfirm} loading={busy}>{confirmLabel}</Btn>
        </div>
      }
    >
      <div class="wc-confirm__body">{body}</div>
    </Sheet>
  );
}

/* --------------------------------------------------------------- hold button */

export function HoldButton({
  label,
  sublabel,
  onComplete,
  holdMs = 1500,
  variant = 'mint',
  disabled,
  icon
}: {
  label: string;
  sublabel?: string;
  onComplete: () => void;
  holdMs?: number;
  variant?: BtnVariant;
  disabled?: boolean;
  icon?: ComponentChildren;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const frame = useRef(0);
  const startedAt = useRef(0);
  const completed = useRef(false);

  const stop = useCallback((reset = true) => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
    setHolding(false);
    if (reset) setProgress(0);
    startedAt.current = 0;
  }, []);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    setProgress(1);
    setHolding(false);
    onComplete();
    window.setTimeout(() => {
      completed.current = false;
      setProgress(0);
    }, 600);
  }, [onComplete]);

  const start = useCallback(() => {
    if (disabled || holding || completed.current) return;
    startedAt.current = performance.now();
    setHolding(true);
    const tick = (time: number) => {
      const elapsed = time - startedAt.current;
      const pct = clamp(elapsed / holdMs, 0, 1);
      setProgress(pct);
      if (pct >= 1) {
        finish();
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [disabled, finish, holdMs, holding]);

  useEffect(() => () => {
    if (frame.current) cancelAnimationFrame(frame.current);
  }, []);

  const radius = 22;
  const circumference = 2 * Math.PI * radius;

  return (
    <button
      type="button"
      class={cls('wc-hold', `wc-hold--${variant}`, holding && 'is-holding', progress >= 1 && 'is-done')}
      disabled={disabled}
      onPointerDown={(event) => {
        event.preventDefault();
        (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        start();
      }}
      onPointerUp={() => stop(true)}
      onPointerLeave={() => stop(true)}
      onPointerCancel={() => stop(true)}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          start();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === ' ' || event.key === 'Enter') stop(true);
      }}
      aria-label={`${label}. Press and hold for ${(holdMs / 1000).toFixed(1)} seconds.`}
    >
      <span class="wc-hold__ring" aria-hidden="true">
        <svg viewBox="0 0 52 52" width="52" height="52">
          <circle class="wc-hold__track" cx="26" cy="26" r={radius} fill="none" strokeWidth="3" />
          <circle
            class="wc-hold__fill"
            cx="26"
            cy="26"
            r={radius}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - progress)}
            transform="rotate(-90 26 26)"
          />
        </svg>
        <span class="wc-hold__glyph">{progress >= 1 ? <Check size={18} /> : icon}</span>
      </span>
      <span class="wc-hold__text">
        <span class="wc-hold__label">{progress >= 1 ? 'Confirmed' : label}</span>
        {sublabel ? <span class="wc-hold__sub">{sublabel}</span> : null}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------- toasts */

interface ToastItem {
  id: string;
  message: string;
  body?: string;
  tone: 'success' | 'error' | 'info';
  duration: number;
}

type ToastFn = (message: string, options?: { body?: string; tone?: 'success' | 'error' | 'info'; duration?: number }) => void;

const ToastContext = createContext<ToastFn>(() => undefined);

export function useToast(): ToastFn {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ComponentChildren }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback<ToastFn>((message, options) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const item: ToastItem = {
      id,
      message,
      body: options?.body,
      tone: options?.tone ?? 'info',
      duration: options?.duration ?? 4200
    };
    setItems((current) => [...current.slice(-2), item]);
    const timer = window.setTimeout(() => dismiss(id), item.duration);
    timers.current.set(id, timer);
  }, [dismiss]);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div class="wc-toasts" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} class={cls('wc-toast', `wc-toast--${item.tone}`)}>
            <span class="wc-toast__mark" aria-hidden="true">
              {item.tone === 'success' ? <Check size={16} /> : item.tone === 'error' ? <X size={16} /> : <span>•</span>}
            </span>
            <div class="wc-toast__text">
              <span class="wc-toast__title">{item.message}</span>
              {item.body ? <span class="wc-toast__body">{item.body}</span> : null}
            </div>
            <button type="button" class="wc-toast__close" aria-label="Dismiss" onClick={() => dismiss(item.id)}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* --------------------------------------------------------------------- misc */

export function CopyButton({ text, label = 'Copy', size = 'sm' }: { text: string; label?: string; size?: BtnSize }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast('Could not copy — select it manually.', { tone: 'error' });
    }
  }, [text, toast]);

  return (
    <Btn size={size} variant={copied ? 'mint' : 'secondary'} icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copy}>
      {copied ? 'Copied' : label}
    </Btn>
  );
}

export function Kbd({ children }: { children: ComponentChildren }) {
  return <kbd class="wc-kbd">{children}</kbd>;
}

export function KeyValue({
  rows,
  dense
}: {
  rows: Array<{ key: string; value: ComponentChildren; mono?: boolean }>;
  dense?: boolean;
}) {
  return (
    <dl class={cls('wc-kv', dense && 'wc-kv--dense')}>
      {rows.map((row) => (
        <div class="wc-kv__row" key={row.key}>
          <dt>{row.key}</dt>
          <dd class={row.mono ? 'wc-mono' : undefined}>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionLabel({ children, right }: { children: ComponentChildren; right?: ComponentChildren }) {
  return (
    <div class="wc-sectionlabel">
      <span>{children}</span>
      {right ? <span class="wc-sectionlabel__right">{right}</span> : null}
    </div>
  );
}

/** Highlights a token inside a string without dangerouslySetInnerHTML. */
export function Highlight({ text, query }: { text: string; query?: string }) {
  const parts = useMemo(() => {
    const needle = (query ?? '').trim();
    if (!needle) return [{ text, hit: false }];
    const index = text.toLowerCase().indexOf(needle.toLowerCase());
    if (index < 0) return [{ text, hit: false }];
    return [
      { text: text.slice(0, index), hit: false },
      { text: text.slice(index, index + needle.length), hit: true },
      { text: text.slice(index + needle.length), hit: false }
    ];
  }, [text, query]);
  return (
    <>
      {parts.map((part, index) => (part.hit ? <mark class="wc-mark">{part.text}</mark> : <span>{part.text}</span>))}
    </>
  );
}

/** Status line for the room picker: labeled sample fallback (server unreachable) or a real load error. */
export function RoomsStatus({ fallback, error, onRetry }: { fallback: boolean; error: string | null; onRetry?: () => void }) {
  if (error) return <LoadError what="rooms" message={error} onRetry={onRetry} />;
  if (!fallback) return null;
  return (
    <div class="wc-note wc-note--preview" role="status" data-testid="rooms-fallback">
      <p>
        <strong>Sample room list.</strong> The server could not be reached, so these rooms are placeholders, not your household's rooms.
      </p>
      {onRetry ? (
        <Btn size="sm" onClick={onRetry}>
          Retry
        </Btn>
      ) : null}
    </div>
  );
}
