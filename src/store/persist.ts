import { createJSONStorage, type StateStorage } from 'zustand/middleware';

/** localStorage wrapper that never throws (private mode, quota, corrupted JSON). */
const safe: StateStorage = {
  getItem: (k) => {
    try {
      const v = localStorage.getItem(k);
      if (v !== null) JSON.parse(v); // validate
      return v;
    } catch {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignore */
      }
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage full or unavailable: keep playing in memory */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};
export const safeStorage = createJSONStorage(() => safe);
