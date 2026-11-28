import { useCC } from '../../store/gameStores';
import { GameShell } from '../../components/game-ui/GameShell';
import { SimulationLab } from '../../components/game-ui/SimulationLab';
import { ConceptMap } from '../../components/game-ui/ConceptMap';
import { CC_PARAMS } from '../../simulation/params';
import { DIFFICULTIES } from '../../types/common';
import { SCENARIOS } from '../../scenarios/coalition';
import { cr } from '../../utils/format';
import { CCPlay } from './CCPlay';
import { CCLearn } from './CCLearn';
import { CC_CONCEPT_MAP, CC_TUTORIAL, CCHowTo } from './content';
import { CC_STAGES } from './engine';

export function CCGame() {
  const st = useCC();
  const game = st.game;
  const params = st.simParams;
  return (
    <GameShell
      tab="cc"
      title="Coalition Crisis"
      tagline="The ₹1,000 crore deal: a fair deal is not always a stable deal."
      stages={CC_STAGES}
      current={game ? game.stage : null}
      finished={!!game?.finished}
      howTo={<CCHowTo />}
      hasProgress={!!game && game.decisions.length > 0}
      onRestart={st.restart}
      tutorial={CC_TUTORIAL}
      conceptMap={<ConceptMap rows={CC_CONCEPT_MAP} />}
      play={<CCPlay />}
      learn={<CCLearn />}
      simulate={
        <SimulationLab
          game="cc"
          paramDefs={CC_PARAMS}
          params={params}
          setParams={st.setSimParams}
          result={st.sim}
          setResult={st.setSim}
          sens={st.sens}
          setSens={st.setSens}
          defaultStrategies={['equal', 'shapley', 'leastcore', 'adaptive']}
          unitFmt={(v) => cr(v)}
          extraControls={
            <div className="grid grid-cols-2 gap-2">
              <label className="label">Scenario
                <select className="field mt-1" value={(params.scenarioId as string) ?? 'expressway'} onChange={(e) => st.setSimParams({ ...params, scenarioId: e.target.value })}>
                  {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                </select>
              </label>
              <label className="label">Difficulty
                <select className="field mt-1" value={(params.difficulty as string) ?? 'intermediate'} onChange={(e) => st.setSimParams({ ...params, difficulty: e.target.value })}>
                  {DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
            </div>
          }
          describeAssumptions={
            <ul className="list-disc space-y-1 pl-5 text-[13.5px]">
              <li>Each run plays all eight stages of the chosen scenario with seeded randomness: partner personalities are drawn at random (except yours), and the shock's occurrence and size (±30%) vary.</li>
              <li>"Synergy level" scales every coalition's surplus over its members' standalone values (1 = the scenario as designed); scenarios with fewer companies ignore a company index beyond their size.</li>
              <li>Partners accept shares at least equal to their credible claims (with personality margins); stability tolerances use the least-core ε when the Core is empty.</li>
              <li>Payoffs are in ₹ crore; values are synthetic.</li>
            </ul>
          }
        />
      }
    />
  );
}
