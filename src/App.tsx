import { useEffect } from 'react';
import { TopBar } from './components/navigation/TopBar';
import { useApp } from './store/appStore';
import { EVWars } from './games/ev-wars/EVWars';
import { SCWars } from './games/supplychain-wars/SCWars';
import { CCGame } from './games/coalition-crisis/CCGame';

export default function App() {
  const tab = useApp((s) => s.tab);
  const dark = useApp((s) => s.dark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash.replace('#/', '');
      if (h === 'ev' || h === 'sc' || h === 'cc') useApp.getState().setTab(h);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    if (window.location.hash !== `#/${tab}`) window.location.hash = `#/${tab}`;
    window.scrollTo({ top: 0 });
  }, [tab]);
  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-[1440px] px-3 py-5 sm:px-5">
        {/* Each game keeps its own persisted store, so switching tabs never loses progress. */}
        {tab === 'ev' && <EVWars />}
        {tab === 'sc' && <SCWars />}
        {tab === 'cc' && <CCGame />}
      </main>
      <footer className="muted mx-auto max-w-[1440px] px-5 pb-8 text-[12px] print:hidden">STRATEGOS – Strategic Decision Lab. Synthetic data for education. Runs entirely in your browser.</footer>
    </div>
  );
}
