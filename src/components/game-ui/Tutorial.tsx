import { useState } from 'react';
import { X } from 'lucide-react';

export interface TutorialStep {
  title: string;
  body: string;
}
export function Tutorial({ steps, onClose }: { steps: TutorialStep[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const s = steps[i];
  return (
    <div className="fixed bottom-4 right-4 z-40 w-[min(380px,calc(100vw-2rem))] rounded-[14px] border-2 accent-border bg-white p-4 shadow-lift dark:bg-night-2" role="dialog" aria-label="Guided tutorial">
      <div className="mb-1 flex items-start justify-between gap-2">
        <div className="accent-text text-[12px] font-bold tabular-nums">Tutorial {i + 1} / {steps.length}</div>
        <button className="btn-quiet -mr-2 -mt-1 px-1.5 py-1" onClick={onClose} aria-label="Skip tutorial"><X size={16} /></button>
      </div>
      <h3 className="mb-1 text-[16px] font-bold">{s.title}</h3>
      <p className="text-[13.5px] leading-relaxed">{s.body}</p>
      <div className="mt-3 flex justify-between">
        <button className="btn-quiet" onClick={onClose}>Skip tutorial</button>
        <div className="flex gap-2">
          {i > 0 && <button className="btn-ghost" onClick={() => setI(i - 1)}>Back</button>}
          {i < steps.length - 1 ? <button className="btn-primary" onClick={() => setI(i + 1)}>Next</button> : <button className="btn-primary" onClick={onClose}>Start playing</button>}
        </div>
      </div>
    </div>
  );
}
