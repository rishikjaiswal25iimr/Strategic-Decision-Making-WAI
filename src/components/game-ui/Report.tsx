import type { ReactNode } from 'react';
import { Award, Download, Printer, TrendingUp, Wrench } from 'lucide-react';
import type { Achievement, DecisionReview, Feedback } from '../../types/common';
import { Accordion, Panel } from '../common/ui';

export function ScoreDial({ score, label }: { score: number; label: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 130 130" className="h-28 w-28 shrink-0" role="img" aria-label={`Score ${score.toFixed(0)} out of 100`}>
        <circle cx="65" cy="65" r={r} fill="none" strokeWidth="12" className="stroke-ink/10 dark:stroke-white/10" />
        <circle cx="65" cy="65" r={r} fill="none" strokeWidth="12" stroke="var(--accent)" strokeDasharray={`${(c * score) / 100} ${c}`} strokeLinecap="round" transform="rotate(-90 65 65)" />
        <text x="65" y="72" textAnchor="middle" fontSize="30" fontWeight={800} className="fill-ink dark:fill-white" style={{ fontStretch: '120%' }}>{score.toFixed(0)}</text>
      </svg>
      <div>
        <div className="muted text-[13px]">Final score out of 100</div>
        <div className="wide text-[22px] font-extrabold leading-tight">{label}</div>
      </div>
    </div>
  );
}

export function ScoreBreakdown({ components }: { components: { id: string; label: string; weight: number; score: number; detail: string }[] }) {
  return (
    <div className="space-y-2.5">
      {components.map((c) => (
        <div key={c.id}>
          <div className="flex items-baseline justify-between gap-2 text-[13.5px]">
            <span className="font-semibold">{c.label}</span>
            <span className="tabular-nums"><b>{c.score.toFixed(0)}</b><span className="muted"> × {(c.weight * 100).toFixed(0)}%</span></span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10">
            <div className={`h-full rounded-full ${c.score >= 70 ? 'bg-good' : c.score >= 45 ? 'bg-warn' : 'bg-bad'}`} style={{ width: `${c.score}%` }} />
          </div>
          <p className="muted mt-0.5 text-[12.5px] leading-snug">{c.detail}</p>
        </div>
      ))}
    </div>
  );
}

export function ReviewList({ reviews }: { reviews: DecisionReview[] }) {
  return (
    <div className="space-y-2">
      {reviews.map((r, i) => (
        <Accordion key={i} title={<span><span className="accent-text tabular-nums">{r.stage}</span> <span className="muted font-normal">— {r.concept}</span></span>} defaultOpen={i === 0}>
          <dl className="grid gap-2 text-[13.5px] sm:grid-cols-2">
            {([
              ['Situation', r.situation],
              ['Your decision', r.choice],
              ['Alternatives', r.alternatives],
              ['Opponents', r.opponent],
              ['What happened', r.outcome],
              ['Theoretical benchmark', r.benchmark],
              ...(r.regret ? [['Regret (opportunity cost)', r.regret]] : []),
              ['Managerial lesson', r.lesson],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className={k === 'Theoretical benchmark' || k === 'Managerial lesson' ? 'sm:col-span-2' : ''}>
                <dt className="font-bold">{k}</dt>
                <dd className="leading-relaxed">{v}</dd>
              </div>
            ))}
          </dl>
        </Accordion>
      ))}
    </div>
  );
}

export function FeedbackAndAchievements({ feedback, achievements }: { feedback: Feedback[]; achievements: Achievement[] }) {
  const s = feedback.filter((f) => f.kind === 'strength');
  const w = feedback.filter((f) => f.kind === 'improve');
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Panel title={<span className="flex items-center gap-2"><TrendingUp size={16} className="text-good" />Strengths</span>}>
        {s.length ? <ul className="space-y-1.5 text-[13.5px]">{s.map((f, i) => <li key={i}>{f.text}</li>)}</ul> : <p className="muted text-[13.5px]">No standout strengths this time — try the counterfactual explorer to see what would have worked.</p>}
      </Panel>
      <Panel title={<span className="flex items-center gap-2"><Wrench size={16} className="text-warn" />To improve</span>}>
        {w.length ? <ul className="space-y-1.5 text-[13.5px]">{w.map((f, i) => <li key={i}>{f.text}</li>)}</ul> : <p className="muted text-[13.5px]">Nothing major to fix.</p>}
      </Panel>
      <Panel title={<span className="flex items-center gap-2"><Award size={16} className="accent-text" />Achievements</span>}>
        {achievements.length ? (
          <ul className="space-y-1.5 text-[13.5px]">
            {achievements.map((a) => (
              <li key={a.id}><b>{a.label}</b> <span className="muted">— {a.description}</span></li>
            ))}
          </ul>
        ) : (
          <p className="muted text-[13.5px]">None unlocked. Each achievement requires a specific measured result.</p>
        )}
      </Panel>
    </div>
  );
}

export function Timeline({ items }: { items: { t: string; label: string; tone?: 'good' | 'bad' | 'event' | 'info' }[] }) {
  return (
    <ol className="relative ml-2 border-l border-ink/15 dark:border-white/15">
      {items.map((it, i) => (
        <li key={i} className="mb-2.5 ml-4">
          <span className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ${it.tone === 'good' ? 'bg-good' : it.tone === 'bad' ? 'bg-bad' : it.tone === 'event' ? 'bg-warn' : 'bg-ink/40 dark:bg-white/40'}`} />
          <div className="text-[13px]"><span className="accent-text mr-1.5 font-bold tabular-nums">{it.t}</span>{it.label}</div>
        </li>
      ))}
    </ol>
  );
}

export function ReportActions({ onHistory, onMetrics, onParams, extra }: { onHistory: () => void; onMetrics: () => void; onParams: () => void; extra?: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <button className="btn-ghost" onClick={onHistory}><Download size={15} />Game history (CSV)</button>
      <button className="btn-ghost" onClick={onMetrics}><Download size={15} />Performance metrics (CSV)</button>
      <button className="btn-ghost" onClick={onParams}><Download size={15} />Scenario & seed (JSON)</button>
      <button className="btn-ghost" onClick={() => window.print()}><Printer size={15} />Printable summary</button>
      {extra}
    </div>
  );
}
