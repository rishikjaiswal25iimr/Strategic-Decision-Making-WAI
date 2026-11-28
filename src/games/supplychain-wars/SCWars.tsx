import { useSC } from '../../store/gameStores';
import { GameShell } from '../../components/game-ui/GameShell';
import { SimulationLab } from '../../components/game-ui/SimulationLab';
import { ConceptMap } from '../../components/game-ui/ConceptMap';
import { SC_PARAMS } from '../../simulation/params';
import { DIFFICULTIES } from '../../types/common';
import { lk } from '../../utils/format';
import { SCPlay } from './SCPlay';
import { SCLearn } from './SCLearn';
import { SC_CONCEPT_MAP, SC_TUTORIAL, SCHowTo } from './content';
import { SC_STAGES } from './engine';

export function SCWars() {
  const st = useSC();
  const game = st.game;
  const params = st.simParams;
  return (
    <GameShell
      tab="sc"
      title="SupplyChain Wars"
      tagline="The procurement game: price, quality, trust and resilience."
      stages={SC_STAGES}
      current={game ? game.month : null}
      finished={!!game?.finished}
      howTo={<SCHowTo />}
      hasProgress={!!game && game.months.length > 0}
      onRestart={st.restart}
      tutorial={SC_TUTORIAL}
      conceptMap={<ConceptMap rows={SC_CONCEPT_MAP} />}
      play={<SCPlay />}
      learn={<SCLearn />}
      simulate={
        <SimulationLab
          game="sc"
          paramDefs={SC_PARAMS}
          params={params}
          setParams={st.setSimParams}
          result={st.sim}
          setResult={st.setSim}
          sens={st.sens}
          setSens={st.setSens}
          defaultStrategies={['lowest', 'quality', 'diversified', 'adaptive']}
          unitFmt={(v) => lk(v, 0)}
          extraControls={
            <label className="label">Difficulty
              <select className="field mt-1" value={(params.difficulty as string) ?? 'intermediate'} onChange={(e) => st.setSimParams({ ...params, difficulty: e.target.value })}>
                {DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
          }
          describeAssumptions={
            <ul className="list-disc space-y-1 pl-5 text-[13.5px]">
              <li>Each run is a full 12-month procurement year with seeded supplier types, costs, capacities, personalities, test outcomes, delivery draws and a disruption.</li>
              <li>Unreliable suppliers: 9% defects and 25% late deliveries (reliable: 2% and 5%); high effort reduces both by 40%. In harder difficulties unreliable suppliers also have lower costs (adverse selection).</li>
              <li>Total procurement cost includes purchases, legacy and spot buying, verification, negotiation delay, defect handling and escapes, lost production, holding, bonuses, development and expediting, minus penalties and partnership savings.</li>
              <li>Strategies are fixed decision rules; negotiation strategies estimate the supplier's walk-away price from its auction bid.</li>
            </ul>
          }
        />
      }
    />
  );
}
