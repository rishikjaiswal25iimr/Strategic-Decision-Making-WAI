import type { ReactNode } from 'react';
import { Accordion } from '../common/ui';

export interface ConceptText {
  what: string;
  why: string;
  how: string;
  inGame: string;
  change: string;
  lesson: string;
  limits: string;
  sessions: string;
}
/** The seven-question explanation framework used throughout Learning Mode. */
export function ConceptCard({ title, text, children }: { title: string; text: ConceptText; children?: ReactNode }) {
  const rows: [string, string][] = [
    ['What does it mean?', text.what],
    ['Why does it matter?', text.why],
    ['How is it calculated?', text.how],
    ['Where does it appear in the game?', text.inGame],
    ['What happens when assumptions change?', text.change],
    ['Managerial lesson', text.lesson],
    ['Limitations of the model', text.limits],
  ];
  return (
    <section className="panel p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[18px] font-bold">{title}</h3>
        <span className="muted text-[12.5px]">Course: {text.sessions}</span>
      </div>
      <p className="mb-3 max-w-[75ch] text-[14.5px] leading-relaxed">{text.what}</p>
      {children && <div className="mb-3">{children}</div>}
      <Accordion title="The full explanation (seven questions)">
        <dl className="grid gap-3 sm:grid-cols-2">
          {rows.slice(1).map(([q, a]) => (
            <div key={q}>
              <dt className="text-[13px] font-bold">{q}</dt>
              <dd className="mt-0.5 text-[13.5px] leading-relaxed">{a}</dd>
            </div>
          ))}
        </dl>
      </Accordion>
    </section>
  );
}

export function LearnLayout({ topics, active, onPick, children }: { topics: { id: string; label: string }[]; active: string; onPick: (id: string) => void; children: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <nav aria-label="Learning topics" className="flex gap-1 overflow-x-auto lg:flex-col">
        {topics.map((t) => (
          <button key={t.id} onClick={() => onPick(t.id)} className={`shrink-0 rounded-lg px-3 py-2 text-left text-[13.5px] font-semibold ${active === t.id ? 'accent-soft accent-text' : 'text-ink-2 hover:bg-ink/5 dark:text-slate-300 dark:hover:bg-white/5'}`}>
            {t.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}
