import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { safeStorage } from './persist';

export type Tab = 'ev' | 'sc' | 'cc';
export type Mode = 'play' | 'simulate' | 'learn';
interface AppState {
  tab: Tab;
  modes: Record<Tab, Mode>;
  dark: boolean;
  hints: boolean;
  tutorialSeen: Record<Tab, boolean>;
  setTab: (t: Tab) => void;
  setMode: (t: Tab, m: Mode) => void;
  toggleDark: () => void;
  setHints: (v: boolean) => void;
  markTutorial: (t: Tab, v?: boolean) => void;
}
export const useApp = create<AppState>()(
  persist(
    (set) => ({
      tab: 'ev',
      modes: { ev: 'play', sc: 'play', cc: 'play' },
      dark: false,
      hints: true,
      tutorialSeen: { ev: false, sc: false, cc: false },
      setTab: (tab) => set({ tab }),
      setMode: (t, m) => set((s) => ({ modes: { ...s.modes, [t]: m } })),
      toggleDark: () =>
        set((s) => {
          const dark = !s.dark;
          try {
            document.documentElement.classList.toggle('dark', dark);
            localStorage.setItem('strategos-theme', dark ? 'dark' : 'light');
          } catch {
            /* ignore */
          }
          return { dark };
        }),
      setHints: (hints) => set({ hints }),
      markTutorial: (t, v = true) => set((s) => ({ tutorialSeen: { ...s.tutorialSeen, [t]: v } })),
    }),
    { name: 'strategos-app', version: 1, storage: safeStorage },
  ),
);
