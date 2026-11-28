import { useEV } from '../../store/gameStores';
import { GameShell } from '../../components/game-ui/GameShell';
import { SimulationLab } from '../../components/game-ui/SimulationLab';
import { ConceptMap } from '../../components/game-ui/ConceptMap';
import { EV_PARAMS } from '../../simulation/params';
import { DIFFICULTIES } from '../../types/common';
import { cr } from '../../utils/format';
import { EVPlay } from './EVPlay';
import { EVLearn } from './EVLearn';
import { EV_CONCEPT_MAP, EV_TUTORIAL, EVHowTo } from './content';
import { PROFILES, STAGES } from './engine';

export function EVWars() {
  const game = useEV((s) => s.game);
  const restart = useEV((s) => s.restart);
  const st = useEV();
  const params = st.simParams;
  return (
    <GameShell
      tab="ev"
      title="EV Wars"
      tagline="Battle for market dominance in India's electric-vehicle market."
      stages={STAGES}
      current={game ? game.quarter : null}
      finished={!!game?.finished}
      howTo={<EVHowTo />}
      hasProgress={!!game && game.history.length > 0}
      onRestart={restart}
      tutorial={EV_TUTORIAL}
      conceptMap={<ConceptMap rows={EV_CONCEPT_MAP} />}
      play={<EVPlay />}
      learn={<EVLearn />}
      simulate={
        <SimulationLab
          game="ev"
          paramDefs={EV_PARAMS}
          params={params}
          setParams={st.setSimParams}
          result={st.sim}
          setResult={st.setSim}
          sens={st.sens}
          setSens={st.setSens}
          defaultStrategies={['aggressive', 'moderate', 'wait', 'adaptive']}
          unitFmt={(v) => cr(v)}
          extraControls={
            <div className="grid grid-cols-2 gap-2">
              <label className="label">Difficulty
                <select className="field mt-1" value={(params.difficulty as string) ?? 'intermediate'} onChange={(e) => st.setSimParams({ ...params, difficulty: e.target.value })}>
                  {DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
              <label className="label">Your profile
                <select className="field mt-1" value={(params.profile as string) ?? 'established'} onChange={(e) => st.setSimParams({ ...params, profile: e.target.value })}>
                  {PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
            </div>
          }
          describeAssumptions={
            <ul className="list-disc space-y-1 pl-5 text-[13.5px]">
              <li>Each run is a full 10-quarter game with the selected rival personalities (set by difficulty) and a seeded scenario: demand shocks, VoltRide's cost type, Vahan's reputation motive, R&D outcomes and the disruption event.</li>
              <li>Quarters 1–4: linear inverse demand P = a(1 + g)<sup>t−1</sup>(1 + σε) − bQ. Quarters 5–10: logit demand with potential market M, price sensitivity λ and appeal = 5 + 1.2 × quality + 0.8 × brand.</li>
              <li>Company value = cash + 50% of capacity replacement cost + 3 × average profit of the final two quarters. Synthetic data, not a forecast of real firms.</li>
              <li>Strategies are deterministic decision rules applied with the information a human player would have.</li>
            </ul>
          }
        />
      }
    />
  );
}
