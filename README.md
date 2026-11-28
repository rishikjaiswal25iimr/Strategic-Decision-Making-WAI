# STRATEGOS – Strategic Decision Lab

**Play. Predict. Negotiate. Strategize.**

An interactive game theory and business strategy simulation platform, built for *Strategic Decision Making: A Game Theoretic Approach* (IIM Ranchi, MBA Term V). Three playable business simulations let users experience competition, information asymmetry, negotiation and coalition formation, and see the game theory behind every outcome.

Everything runs in the browser. There is no server, database, API key or external AI service.

---

## The three games

| Game | You are | Core ideas |
|---|---|---|
| **EV Wars – Battle for Market Dominance** | CEO of a carmaker entering India's EV market (10 quarters) | Entry deterrence and credible threats (game tree, backward induction), capacity commitment, Cournot output competition, R&D payoff matrix, Bayesian inference about a rival's cost, differentiated Bertrand pricing as a repeated game, a charging-alliance Shapley split, market disruption |
| **SupplyChain Wars – The Procurement Game** | Head of Procurement for an EV components maker (12 months) | Adverse selection, reverse auctions (first- vs second-price), screening and Bayesian belief updating, alternating-offer negotiation (ZOPA, BATNA, Nash and Rubinstein benchmarks), moral-hazard contracts, repeated supplier relationships and hold-up, disruption, Gale–Shapley stable matching, a savings coalition |
| **Coalition Crisis – The ₹1,000 Crore Deal** | One company in a project consortium (8 stages, 5 scenarios) | Characteristic functions, coalition formation with credible outside options, imputations, exact Core test by linear programming (with empty-Core and least-core handling), ternary Core diagram, Shapley value with all arrival orders, Shapley–Shubik voting power, shocks and Nash-bargaining renegotiation |

Each game has three modes:

- **Play**: a staged storyline against computer opponents, with forecasts (clearly separated from results), optional hints, an "equilibrium reveal" after each decision, and a full post-game report. The report includes a transparent score out of 100, a decision-by-decision review, hidden information revealed, counterfactual replays, achievements, a timeline and downloads (CSV/JSON, plus a printable summary).
- **Simulate**: a Monte Carlo lab that runs the real game engine with predefined strategies (100–10,000 runs, in a Web Worker with progress and cancel). Includes summary statistics, histograms, 5–95% ranges, risk vs return, cumulative distributions, convergence, one- or two-way sensitivity heat maps, reproducible seeds and CSV export.
- **Learn**: interactive labs (editable payoff matrices, game trees, best-response curves, Bertrand paradox, repeated-game tournaments, Bayes trees, the beauty contest, auction simulations, lemons unravelling, bargaining, ultimatum game, moral hazard, Gale–Shapley step-through, Core/Shapley/voting labs). Each concept is explained through seven questions: meaning, why it matters, calculation, where it appears in the game, sensitivity to assumptions, managerial lesson and limitations.

A **Course map** in every game links stages to course sessions and the analytical model used.

## Computer opponents

Most opponents follow transparent, rule-based personalities: rational best response, aggressive, risk-averse, Tit-for-Tat, Grim Trigger, opportunist, behavioural (fairness, anchoring, loss aversion), and random. Some genuinely learn:

- **EV Wars**: Bayesian opponent-type inference over your pricing behaviour with one-step lookahead and exploration; EWMA forecasting of your output. Prediction accuracy is tracked.
- **SupplyChain Wars**: a supplier that maintains a Beta–Bernoulli belief about how often you squeeze it and chooses effort from expected relationship value.
- **Coalition Crisis**: partners that update a belief about your fairness from each offer and toughen against greedy proposers.

Opponents only use information the rules allow: past observations, public data and their own private type. They never see your simultaneous move or your private reservation values.

## Technology

React 18, TypeScript, Vite 5, Tailwind CSS 3, Recharts, Zustand (with versioned localStorage persistence), lucide-react icons, the Archivo variable font (bundled), and Vitest. All mathematics is implemented in `src/engines/` without external math libraries, including a small two-phase simplex LP solver for Core feasibility.

## Repository structure

```text
strategos/
├── index.html, package.json, package-lock.json, vite.config.ts, netlify.toml
├── tailwind.config.js, postcss.config.js, tsconfig*.json, .nvmrc
├── public/favicon.svg
├── src/
│   ├── engines/        normalForm, sequential, competition (Cournot/Bertrand/logit), repeated,
│   │                   bayesian, bargaining, cooperative (Shapley/Core/LP/voting), matching,
│   │                   auction, lp (simplex), rng (seeded), stats
│   ├── games/
│   │   ├── ev-wars/            engine, policies, report, Play/Report/Learn UI, content
│   │   ├── supplychain-wars/   engine, policies, report, Play/Report/Learn UI, content
│   │   └── coalition-crisis/   engine, policies, report, Play/Learn UI, content
│   ├── scenarios/      coalition scenario library (properties verified by tests)
│   ├── simulation/     Monte Carlo runner and parameter definitions
│   ├── workers/        sim.worker.ts (Web Worker)
│   ├── components/     common UI, charts (game tree, payoff matrix, ternary Core, matching
│   │                   network, heat map), game shell, simulation lab, report, navigation
│   ├── store/          independent persisted stores per game + app settings
│   ├── hooks/, types/, utils/, styles/
└── tests/              engines.test.ts (math), games.test.ts (game engines, scenarios, simulation)
```

## Run locally

Requires Node.js 18.18 or later (Node 20 recommended).

```bash
npm install        # install dependencies
npm run dev        # start the dev server at http://localhost:5173
npm run test       # run the test suite (Vitest)
npm run typecheck  # TypeScript type check
npm run build      # production build into dist/
npm run preview    # serve the production build locally
```

## Deploy: GitHub → Netlify

1. Create a new, empty repository on GitHub.
2. Extract the ZIP and upload **the contents of the `strategos` folder**, keeping the folder structure. `package.json` and `netlify.toml` must sit at the top level of the repository, not inside a sub-folder. (GitHub web: "Add file → Upload files" and drag in the files and folders. With git: `git init`, `git add .`, `git commit -m "STRATEGOS"`, `git remote add origin <url>`, `git push -u origin main`.) Do not upload `node_modules` or `dist`; `.gitignore` excludes them.
3. Log in to [Netlify](https://app.netlify.com) and choose **Add new site → Import an existing project → GitHub**.
4. Select the repository.
5. Netlify reads `netlify.toml` automatically. Confirm the settings:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Node version: 20 (set in `netlify.toml`)
6. Click **Deploy**. When the build finishes, open the generated public URL.

No environment variables are needed. A single-page-app redirect is configured, so refreshing any page never shows a 404.

## Model assumptions (summary)

- **All companies and figures are fictional and synthetic.** Results illustrate strategic logic. They are not empirical predictions about real firms.
- **EV Wars.** Quarters 1–4 use P = a(1+g)^(t−1)(1+σε) − bQ with capacity and premium outsourcing constraints. The Cournot equilibrium is solved exactly with an active-set method. Quarters 5–10 use multinomial-logit demand with an outside option. Price best responses are solved exactly, including capacity kinks. Company value = cash + 50% of capacity replacement cost + 3 × the average profit of the last two quarters. The entry tree uses forecast demand for quarters 1–2; "fight" means flooding at capacity while rivals keep their planned output. Price discipline in the repeated game is tacit (rivals react to observed prices); the app states that explicit price-fixing is illegal.
- **SupplyChain Wars.** Supplier types are reliable or unreliable (defects 2% vs 9%, lateness 5% vs 25%). High effort reduces both by 40%. Test likelihoods are shown in the interface. First-price reverse auctions use the uniform-cost equilibrium bid c + (c_hi − c)/n, capped at the reserve (an approximation when the reserve binds). Suppliers accept offers that beat the discounted value of their next counter-offer; behavioural suppliers reject "insulting" offers. Total procurement cost sums each component once.
- **Coalition Crisis.** Transferable utility, with v(∅) = 0 and 2ⁿ coalition values. Core emptiness uses the LP: min ε s.t. x(S) + ε ≥ v(S), x(N) = v(N). The Core is non-empty iff ε* ≤ 0, and ε* defines the least core (an extension beyond the syllabus). Partners judge offers by their *credible claim*: the most they can get by leading a deviation without you while paying its other members their current payoffs. When the Core is empty, unavoidable excess up to ε* is tolerated and not penalised.
- **Scores** are transparent weighted sums of components explained on the report screen. EV Wars and SupplyChain Wars benchmark against a theory-guided strategy replayed on the same seed; Coalition Crisis benchmarks against the Shapley value of the final game.

## Browser storage

Each game's progress, opponents' learned state, decisions, settings and seed are saved in this browser's `localStorage` under separate keys (`strategos-ev`, `strategos-sc`, `strategos-cc`, `strategos-app`). Saves are versioned. Outdated or corrupted saves are discarded automatically, and the app keeps working in memory if storage is unavailable. Restarting one game never affects the others. Simulation results are kept for the session but not persisted, because they can be large.

## Testing and verification

`npm run test` runs 65 tests. They cover pure, mixed (Matching Pennies = ½, ½) and multiple Nash equilibria; iterated dominance; backward induction and credibility; Cournot (P = 100 − Q, c = 20 → 26.667 each), constrained and n-firm Cournot; classical Bertrand; logit equilibrium first-order conditions; the grim-trigger threshold; TFT and Grim behaviour; Bayes updates, including impossible evidence; Nash bargaining (60/100 → 80); Rubinstein and finite-horizon bargaining; Shapley efficiency, symmetry, dummy player and additivity; the course's Examples A, B and C (Core membership, empty Core, Shapley outside the Core and its blocking coalitions); Shapley–Shubik; best coalition structures; the LP solver; Gale–Shapley stability and proposer optimality; auctions; seeded RNG; scenario properties; game-engine feasibility (capacity, cash, allocations, partitions); hidden-information rules; and simulation reproducibility.

## Known limitations

- Models are deliberately simplified for teaching (for example, excess demand is lost rather than rationed between firms, and the reserve-price auction bid is an approximation).
- Monte Carlo batches of 10,000 runs per strategy can take a minute or more on slow devices. They run in a background worker and can be cancelled.
- PDF export uses the browser's print dialog ("Save as PDF") rather than a generated PDF file.
- The interface is in English only.
