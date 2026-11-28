import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Info, X, AlertTriangle, CheckCircle2, Lightbulb } from 'lucide-react';

export function Panel({ title, children, className = '', actions, sub }: { title?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode; sub?: ReactNode }) {
  return (
    <section className={`panel p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h3 className="text-[15px] font-bold">{title}</h3>}
            {sub && <p className="muted mt-0.5 text-[13px]">{sub}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone, hint }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn'; hint?: string }) {
  const c = tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : '';
  return (
    <div className="min-w-0 rounded-lg border border-ink/10 bg-white px-3 py-2 dark:border-white/10 dark:bg-night-2" title={hint}>
      <div className="muted truncate text-[12px] font-medium">{label}</div>
      <div className={`wide truncate text-[17px] font-bold leading-tight ${c}`}>{value}</div>
      {sub && <div className="muted truncate text-[11.5px]">{sub}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'bad' | 'warn' | 'accent' }) {
  const m = {
    neutral: 'bg-ink/5 text-ink-2 dark:bg-white/10 dark:text-slate-300',
    good: 'bg-good/10 text-good dark:bg-good/25 dark:text-emerald-300',
    bad: 'bg-bad/10 text-bad dark:bg-bad/25 dark:text-red-300',
    warn: 'bg-warn/10 text-warn dark:bg-warn/25 dark:text-amber-300',
    accent: 'accent-soft accent-text',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${m}`}>{children}</span>;
}

/** Inline term with an explanation on hover/focus/tap. */
export function Term({ children, tip }: { children: ReactNode; tip: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-block">
      <button type="button" className="cursor-help border-b border-dotted border-current font-semibold" aria-describedby={id} onClick={() => setOpen((o) => !o)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
        {children}
      </button>
      <span role="tooltip" id={id} className={`absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-left text-[12.5px] font-normal leading-snug text-white shadow-lift ${open ? 'block' : 'hidden'}`}>
        {tip}
      </span>
    </span>
  );
}

export function InfoTip({ tip }: { tip: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block align-middle">
      <button type="button" aria-label="More information" className="muted hover:text-ink dark:hover:text-white" onClick={() => setOpen((o) => !o)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onBlur={() => setOpen(false)}>
        <Info size={14} />
      </button>
      {open && <span role="tooltip" className="absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-[12.5px] leading-snug text-white shadow-lift">{tip}</span>}
    </span>
  );
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'bad' | 'good' | 'hint'; title?: ReactNode; children: ReactNode }) {
  const I = tone === 'warn' || tone === 'bad' ? AlertTriangle : tone === 'good' ? CheckCircle2 : tone === 'hint' ? Lightbulb : Info;
  const c = {
    info: 'border-ink/15 bg-paper-2/60 dark:border-white/15 dark:bg-night-3/60',
    warn: 'border-warn/40 bg-warn/5',
    bad: 'border-bad/40 bg-bad/5',
    good: 'border-good/40 bg-good/5',
    hint: 'accent-border accent-soft',
  }[tone];
  const ic = { info: 'muted', warn: 'text-warn', bad: 'text-bad', good: 'text-good', hint: 'accent-text' }[tone];
  return (
    <div className={`flex gap-2.5 rounded-lg border px-3 py-2.5 text-[13.5px] leading-snug ${c}`}>
      <I size={16} className={`mt-0.5 shrink-0 ${ic}`} />
      <div className="min-w-0">
        {title && <div className="mb-0.5 font-semibold">{title}</div>}
        {children}
      </div>
    </div>
  );
}

export function Accordion({ title, children, defaultOpen = false, icon }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; icon?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-ink/10 bg-white dark:border-white/10 dark:bg-night-2">
      <button type="button" className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[14px] font-semibold" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
        <ChevronDown size={16} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-ink/10 px-3.5 py-3 text-[14px] dark:border-white/10">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md', label }: { value: T; options: { id: T; label: ReactNode; icon?: ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md'; label?: string }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-lg border border-ink/12 bg-paper-2/70 p-0.5 dark:border-white/12 dark:bg-night-3">
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex items-center gap-1.5 rounded-md font-semibold transition-colors ${size === 'sm' ? 'px-2.5 py-1 text-[12.5px]' : 'px-3 py-1.5 text-[13.5px]'} ${value === o.id ? 'bg-white text-ink shadow-sm dark:bg-night-2 dark:text-white' : 'text-ink-3 hover:text-ink dark:text-slate-400 dark:hover:text-white'}`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-3 pt-[6vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" className={`panel w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} p-5 shadow-lift outline-none`}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="btn-quiet -mr-2 -mt-1 px-2" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ open, title, body, confirmLabel, onConfirm, onCancel, danger }: { open: boolean; title: string; body: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <div className="mb-4 text-[14px] leading-relaxed">{body}</div>
      <div className="flex justify-end gap-2">
        <button className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className={danger ? 'btn bg-bad text-white hover:brightness-95' : 'btn-primary'} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Progress({ value, max = 1, className = '' }: { value: number; max?: number; className?: string }) {
  const w = Math.max(0, Math.min(100, (value / Math.max(1e-9, max)) * 100));
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-ink/10 dark:bg-white/10 ${className}`} role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100}>
      <div className="accent-bg h-full rounded-full transition-[width]" style={{ width: `${w}%` }} />
    </div>
  );
}

/** Slider + numeric input kept in sync, with validation. */
export function NumberSlider({ label, value, min, max, step, onChange, unit, help, format }: { label: ReactNode; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string; help?: string; format?: (v: number) => string }) {
  const id = useId();
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(Math.round(value * 1000) / 1000)), [value]);
  const commit = (s: string) => {
    const v = Number(s);
    if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
    else setTxt(String(value));
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className="label flex items-center gap-1">
          {label}
          {help && <InfoTip tip={help} />}
        </label>
        <div className="flex items-center gap-1">
          <input aria-label={typeof label === 'string' ? label : 'value'} className="field w-24 px-2 py-1 text-right" value={txt} inputMode="decimal" onChange={(e) => setTxt(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)} />
          {unit && <span className="muted w-max text-[12px]">{unit}</span>}
        </div>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" />
      {format && <div className="muted text-[12px]">{format(value)}</div>}
    </div>
  );
}

export function ProbBar({ p, labelA, labelB }: { p: number; labelA: string; labelB: string }) {
  return (
    <div>
      <div className="flex h-5 overflow-hidden rounded-md text-[11px] font-semibold text-white">
        <div className="flex items-center justify-start overflow-hidden whitespace-nowrap bg-good pl-1.5" style={{ width: `${p * 100}%` }} title={`${labelA} ${(p * 100).toFixed(0)}%`}>
          {p > 0.3 ? `${labelA} ${(p * 100).toFixed(0)}%` : p > 0.12 ? `${(p * 100).toFixed(0)}%` : ''}
        </div>
        <div className="flex items-center justify-end overflow-hidden whitespace-nowrap bg-bad/80 pr-1.5" style={{ width: `${(1 - p) * 100}%` }} title={`${labelB} ${((1 - p) * 100).toFixed(0)}%`}>
          {1 - p > 0.3 ? `${labelB} ${((1 - p) * 100).toFixed(0)}%` : 1 - p > 0.12 ? `${((1 - p) * 100).toFixed(0)}%` : ''}
        </div>
      </div>
    </div>
  );
}

export function KV({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5 text-[13.5px]">
      <span className="muted">{k}</span>
      <span className="text-right font-semibold">{v}</span>
    </div>
  );
}
