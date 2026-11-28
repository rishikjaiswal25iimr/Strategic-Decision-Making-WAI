import { useCallback, useEffect, useRef, useState } from 'react';
import type { SimConfig, SimResult, SensitivityConfig, SensitivityResult } from '../simulation/runner';

type Status = 'idle' | 'running' | 'done' | 'cancelled' | 'error';
export function useSimWorker() {
  const wRef = useRef<Worker | null>(null);
  const idRef = useRef(0);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const cb = useRef<{ onDone?: (r: SimResult) => void; onSens?: (r: SensitivityResult) => void }>({});
  const ensure = useCallback(() => {
    if (wRef.current) return wRef.current;
    const w = new Worker(new URL('../workers/sim.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.id !== idRef.current) return;
      if (m.type === 'progress') setProgress({ done: m.done, total: m.total });
      else if (m.type === 'done') {
        setStatus('done');
        cb.current.onDone?.(m.result);
      } else if (m.type === 'sensitivityDone') {
        setStatus('done');
        cb.current.onSens?.(m.result);
      } else if (m.type === 'cancelled') setStatus('cancelled');
      else if (m.type === 'error') {
        setStatus('error');
        setError(m.message);
      }
    };
    w.onerror = (e) => {
      setStatus('error');
      setError(e.message || 'The simulation worker failed to start.');
    };
    wRef.current = w;
    return w;
  }, []);
  useEffect(() => () => wRef.current?.terminate(), []);
  const run = useCallback((config: SimConfig, onDone: (r: SimResult) => void) => {
    const w = ensure();
    idRef.current++;
    cb.current.onDone = onDone;
    setError(null);
    setStatus('running');
    setProgress({ done: 0, total: config.runs * config.strategies.length });
    w.postMessage({ type: 'run', id: idRef.current, config });
  }, [ensure]);
  const runSens = useCallback((config: SensitivityConfig, onSens: (r: SensitivityResult) => void) => {
    const w = ensure();
    idRef.current++;
    cb.current.onSens = onSens;
    setError(null);
    setStatus('running');
    setProgress({ done: 0, total: config.x.values.length * (config.y?.values.length ?? 1) });
    w.postMessage({ type: 'sensitivity', id: idRef.current, config });
  }, [ensure]);
  const cancel = useCallback(() => {
    wRef.current?.postMessage({ type: 'cancel', id: idRef.current });
  }, []);
  return { status, progress, error, run, runSens, cancel };
}
