import { useState, type ReactNode } from 'react';
import { BookOpen, FlaskConical, Gamepad2, RotateCcw, HelpCircle, GraduationCap } from 'lucide-react';
import { Confirm, Modal, Segmented } from '../common/ui';
import { useApp, type Mode, type Tab } from '../../store/appStore';
import { Tutorial, type TutorialStep } from './Tutorial';

export function GameShell({ tab, title, tagline, stages, current, finished, howTo, onRestart, hasProgress, play, simulate, learn, tutorial, conceptMap }: {
  tab: Tab;
  title: string;
  tagline: string;
  stages: { title: string }[];
  current: number | null; // 1-based stage index in play mode, null if not started
  finished: boolean;
  howTo: ReactNode;
  onRestart: () => void;
  hasProgress: boolean;
  play: ReactNode;
  simulate: ReactNode;
  learn: ReactNode;
  tutorial: TutorialStep[];
  conceptMap: ReactNode;
}) {
  const mode = useApp((s) => s.modes[tab]);
  const setMode = useApp((s) => s.setMode);
  const seen = useApp((s) => s.tutorialSeen[tab]);
  const markTutorial = useApp((s) => s.markTutorial);
  const [howOpen, setHowOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [tut, setTut] = useState(false);
  const total = stages.length;
  return (
    <div className={`theme-${tab}`}>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="wordmark accent-text text-[28px] leading-none sm:text-[34px]">{title}</h1>
          <p className="muted mt-1 text-[14px]">{tagline}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<Mode>
            label="Mode"
            value={mode}
            onChange={(m) => setMode(tab, m)}
            options={[
              { id: 'play', label: 'Play', icon: <Gamepad2 size={15} /> },
              { id: 'simulate', label: 'Simulate', icon: <FlaskConical size={15} /> },
              { id: 'learn', label: 'Learn', icon: <GraduationCap size={15} /> },
            ]}
          />
          <button className="btn-ghost" onClick={() => setHowOpen(true)} aria-haspopup="dialog">
            <HelpCircle size={16} />
            How to play
          </button>
          <button className="btn-quiet" onClick={() => setMapOpen(true)} title="Which course concepts appear where">
            <BookOpen size={16} />
            Course map
          </button>
          <button className="btn-ghost" onClick={() => (hasProgress ? setConfirm(true) : onRestart())}>
            <RotateCcw size={16} />
            Restart game
          </button>
        </div>
      </div>
      {mode === 'play' && (
        <ol className="mb-4 flex gap-1 overflow-x-auto pb-1" aria-label="Game stages">
          {stages.map((s, i) => {
            const n = i + 1;
            const state = current === null ? 'todo' : finished || n < current ? 'done' : n === current ? 'now' : 'todo';
            return (
              <li key={i} className="min-w-[92px] flex-1" aria-current={state === 'now' ? 'step' : undefined}>
                <div className={`h-1.5 rounded-full ${state === 'done' ? 'accent-bg opacity-60' : state === 'now' ? 'accent-bg' : 'bg-ink/10 dark:bg-white/10'}`} />
                <div className={`mt-1 truncate text-[11.5px] ${state === 'now' ? 'accent-text font-bold' : 'muted'}`}>
                  <span className="tabular-nums">{n}</span> {s.title}
                </div>
              </li>
            );
          })}
          <li className="muted shrink-0 self-end pl-2 text-[12px] font-semibold">{current === null ? `${total} stages` : finished ? 'Complete' : `Stage ${current} of ${total}`}</li>
        </ol>
      )}
      <div>{mode === 'play' ? play : mode === 'simulate' ? simulate : learn}</div>
      <Modal open={howOpen} onClose={() => setHowOpen(false)} title={`How to play ${title}`} wide>
        <div className="prose-s max-h-[70vh] overflow-y-auto pr-1 text-[14px]">{howTo}</div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => { setHowOpen(false); setTut(true); }}>Start the guided tutorial</button>
          <button className="btn-primary" onClick={() => setHowOpen(false)}>Got it</button>
        </div>
      </Modal>
      <Modal open={mapOpen} onClose={() => setMapOpen(false)} title="Course concept map" wide>
        <div className="max-h-[70vh] overflow-y-auto">{conceptMap}</div>
      </Modal>
      <Confirm
        open={confirm}
        title={`Restart ${title}?`}
        body={<>This discards the current game, its history and what the computer opponents have learned. Your other two games are not affected. You can replay the same scenario (same seed) from the setup screen.</>}
        confirmLabel="Restart game"
        danger
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          onRestart();
        }}
      />
      {(tut || (!seen && mode === 'play')) && (
        <Tutorial
          steps={tutorial}
          onClose={() => {
            setTut(false);
            markTutorial(tab);
          }}
        />
      )}
    </div>
  );
}
