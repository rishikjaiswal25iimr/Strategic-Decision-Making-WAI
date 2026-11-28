import { useState } from 'react';
import { Moon, Sun, Info, Zap, Truck, Handshake } from 'lucide-react';
import { useApp, type Tab } from '../../store/appStore';
import { Modal } from '../common/ui';
import { About } from './About';

const TABS: { id: Tab; label: string; sub: string; icon: typeof Zap; color: string }[] = [
  { id: 'ev', label: 'EV Wars', sub: 'Compete', icon: Zap, color: '#0A8FB0' },
  { id: 'sc', label: 'SupplyChain Wars', sub: 'Procure', icon: Truck, color: '#0E8A63' },
  { id: 'cc', label: 'Coalition Crisis', sub: 'Cooperate', icon: Handshake, color: '#6A3FD0' },
];

export function TopBar() {
  const tab = useApp((s) => s.tab);
  const setTab = useApp((s) => s.setTab);
  const dark = useApp((s) => s.dark);
  const toggleDark = useApp((s) => s.toggleDark);
  const [about, setAbout] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b border-ink/10 bg-paper/90 backdrop-blur dark:border-white/10 dark:bg-night/90 print:hidden">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2.5 sm:px-5">
        <a href="#" onClick={(e) => e.preventDefault()} className="flex items-baseline gap-2" aria-label="STRATEGOS – Strategic Decision Lab">
          <span className="wordmark text-[22px] tracking-tight">STRATEGOS</span>
          <span className="muted hidden text-[12.5px] font-medium md:inline">Strategic Decision Lab</span>
        </a>
        <nav className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto md:flex-1 md:justify-center" aria-label="Games">
          {TABS.map((t) => {
            const I = t.icon;
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={on ? 'page' : undefined}
                className={`relative flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[14px] font-bold transition-colors ${on ? 'bg-white text-ink dark:bg-night-2 dark:text-white' : 'text-ink-3 hover:bg-white/60 hover:text-ink dark:text-slate-400 dark:hover:bg-night-2/60 dark:hover:text-white'}`}
              >
                <I size={16} style={{ color: on ? t.color : undefined }} />
                <span className="wide">{t.label}</span>
                {on && <span className="absolute inset-x-3 -bottom-[11px] h-[3px] rounded-full" style={{ background: t.color }} />}
              </button>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <button className="btn-quiet px-2.5" onClick={() => setAbout(true)}><Info size={16} /><span className="hidden sm:inline">About</span></button>
          <button className="btn-quiet px-2.5" onClick={toggleDark} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
        </div>
      </div>
      <Modal open={about} onClose={() => setAbout(false)} title="About STRATEGOS" wide>
        <About />
      </Modal>
    </header>
  );
}
