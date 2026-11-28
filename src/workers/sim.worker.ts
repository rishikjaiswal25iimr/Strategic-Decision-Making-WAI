/// <reference lib="webworker" />
import { runOne, summarizeResult, runSensitivityCell, type SimConfig, type SensitivityConfig, type Outcome } from '../simulation/runner';

type Msg = { type: 'run'; id: number; config: SimConfig } | { type: 'sensitivity'; id: number; config: SensitivityConfig } | { type: 'cancel'; id: number };
const cancelled = new Set<number>();
const ctx = self as unknown as DedicatedWorkerGlobalScope;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

ctx.onmessage = async (e: MessageEvent<Msg>) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    cancelled.add(msg.id);
    return;
  }
  try {
    if (msg.type === 'run') {
      const cfg = msg.config;
      const per: Outcome[][] = cfg.strategies.map(() => []);
      const total = cfg.runs * cfg.strategies.length;
      let done = 0;
      let last = 0;
      for (let i = 0; i < cfg.runs; i++) {
        for (let k = 0; k < cfg.strategies.length; k++) {
          per[k].push(runOne(cfg.game, cfg.strategies[k], cfg.seed + i, cfg.params));
          done++;
        }
        if (done - last >= Math.max(10, Math.floor(total / 100))) {
          last = done;
          ctx.postMessage({ type: 'progress', id: msg.id, done, total });
          await tick();
          if (cancelled.has(msg.id)) {
            ctx.postMessage({ type: 'cancelled', id: msg.id, done, total });
            return;
          }
        }
      }
      ctx.postMessage({ type: 'done', id: msg.id, result: summarizeResult(cfg, per) });
    } else if (msg.type === 'sensitivity') {
      const c = msg.config;
      const ys = c.y ? c.y.values : [null];
      const total = c.x.values.length * ys.length;
      const cells: { x: number; y: number | null; mean: number; sd: number }[] = [];
      let done = 0;
      for (const yv of ys)
        for (const xv of c.x.values) {
          const r = runSensitivityCell(c, xv, yv);
          cells.push({ x: xv, y: yv, ...r });
          done++;
          ctx.postMessage({ type: 'progress', id: msg.id, done, total });
          await tick();
          if (cancelled.has(msg.id)) {
            ctx.postMessage({ type: 'cancelled', id: msg.id, done, total });
            return;
          }
        }
      ctx.postMessage({ type: 'sensitivityDone', id: msg.id, result: { config: c, cells } });
    }
  } catch (err) {
    ctx.postMessage({ type: 'error', id: msg.id, message: err instanceof Error ? err.message : String(err) });
  }
};
