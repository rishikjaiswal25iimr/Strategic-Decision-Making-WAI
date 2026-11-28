/**
 * Independent persisted stores for each game. Restarting one game never touches another.
 * Each store is versioned; outdated or corrupted saves are discarded safely.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeStorage } from './persist';
import { EV_VERSION, type EVState, type EVConfig } from '../games/ev-wars/engine';
import { SC_VERSION, type SCState, type SCConfig } from '../games/supplychain-wars/engine';
import { CC_VERSION, type CCState, type CCConfig } from '../games/coalition-crisis/engine';
import type { SimResult, SensitivityResult } from '../simulation/runner';

interface GameStore<S, C> {
  game: S | null;
  lastConfig: Partial<C> | null;
  sim: SimResult | null;
  sens: SensitivityResult | null;
  simParams: Record<string, number | string>;
  setGame: (g: S | null) => void;
  setConfig: (c: Partial<C>) => void;
  setSim: (r: SimResult | null) => void;
  setSens: (r: SensitivityResult | null) => void;
  setSimParams: (p: Record<string, number | string>) => void;
  restart: () => void;
}
function makeStore<S extends { version: number }, C>(name: string, version: number) {
  return create<GameStore<S, C>>()(
    persist(
      (set) => ({
        game: null,
        lastConfig: null,
        sim: null,
        sens: null,
        simParams: {},
        setGame: (game) => set({ game }),
        setConfig: (lastConfig) => set({ lastConfig }),
        setSim: (sim) => set({ sim }),
        setSens: (sens) => set({ sens }),
        setSimParams: (simParams) => set({ simParams }),
        restart: () => set({ game: null }),
      }),
      {
        name,
        version,
        storage: safeStorage,
        // simulation batches can be large: persist only the summaries we need
        partialize: (s) => ({ game: s.game, lastConfig: s.lastConfig, simParams: s.simParams }),
        migrate: () => ({ game: null, lastConfig: null, simParams: {} }) as unknown as GameStore<S, C>,
        merge: (persisted, current) => {
          const p = persisted as Partial<GameStore<S, C>> | undefined;
          if (!p || (p.game && (p.game as S).version !== version)) return current;
          return { ...current, ...p };
        },
      },
    ),
  );
}
export const useEV = makeStore<EVState, EVConfig>('strategos-ev', EV_VERSION);
export const useSC = makeStore<SCState, SCConfig>('strategos-sc', SC_VERSION);
export const useCC = makeStore<CCState, CCConfig>('strategos-cc', CC_VERSION);
