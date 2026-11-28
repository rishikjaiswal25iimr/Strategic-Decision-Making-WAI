import { Accordion } from '../common/ui';

export function About() {
  return (
    <div className="prose-s max-h-[70vh] space-y-3 overflow-y-auto pr-1 text-[14px]">
      <p className="text-[15px]"><b>Play. Predict. Negotiate. Strategize.</b> STRATEGOS is an interactive laboratory for strategic decision-making. Three business simulations let you experience competition, information asymmetry, negotiation and coalition-building — and see the game theory that drives each outcome.</p>
      <ul>
        <li><b>EV Wars</b> — sequential entry, Cournot and Bertrand competition, R&D dilemmas, Bayesian inference and repeated pricing.</li>
        <li><b>SupplyChain Wars</b> — reverse auctions, screening and signalling, bargaining, moral hazard, repeated supplier relationships and stable matching.</li>
        <li><b>Coalition Crisis</b> — characteristic functions, the Core, the Shapley value, voting power and renegotiation.</li>
      </ul>
      <p>Each game has three modes: <b>Play</b> (decide against computer opponents), <b>Simulate</b> (Monte Carlo experiments with the same engine) and <b>Learn</b> (interactive explanations).</p>
      <Accordion title="Methodology and data">
        <ul>
          <li>All companies, prices and figures are fictional and synthetic. Results illustrate strategic logic; they are not predictions about real firms or industries.</li>
          <li>Every equilibrium, Shapley value, Core test, posterior and bargaining benchmark shown is computed by the app's own engine from the model's actual payoffs — none are hard-coded.</li>
          <li>Random events use seeded pseudo-random numbers, so the same seed reproduces the same scenario.</li>
          <li>Everything runs in your browser. Progress is saved in this browser's local storage; nothing is sent to a server.</li>
        </ul>
      </Accordion>
      <Accordion title="Computer opponents and AI">
        <p>Most opponents follow transparent, rule-based personalities (rational best response, aggressive, risk-averse, Tit-for-Tat, Grim Trigger, behavioural). A few genuinely learn: Bayesian opponent-type inference and online forecasting in EV Wars, Beta-Bernoulli learning of your squeeze behaviour in SupplyChain Wars, and belief updating about your fairness in Coalition Crisis. Opponents only use information the game's rules allow them to see.</p>
      </Accordion>
      <Accordion title="Complementary extensions">
        <p>Reverse auctions, Monte Carlo simulation, the least core and adaptive learning opponents are complementary tools used alongside the course concepts; they are not claimed to be part of the syllabus.</p>
      </Accordion>
      <p className="muted text-[12.5px]">Built as a Working-with-AI project for Strategic Decision Making: A Game Theoretic Approach (IIM Ranchi, MBA Term V).</p>
    </div>
  );
}
