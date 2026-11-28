export type Difficulty = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export const DIFFICULTIES: { id: Difficulty; label: string; blurb: string }[] = [
  { id: 'beginner', label: 'Beginner', blurb: 'Predictable opponents, generous information and detailed hints.' },
  { id: 'intermediate', label: 'Intermediate', blurb: 'Reciprocating and aggressive rivals, moderate uncertainty.' },
  { id: 'advanced', label: 'Advanced', blurb: 'Unforgiving rivals, a learning AI, more market noise, fewer hints.' },
  { id: 'expert', label: 'Expert', blurb: 'Adaptive learners with end-game awareness, high uncertainty, minimal hints.' },
];

export interface ScoreComponent {
  id: string;
  label: string;
  weight: number; // 0..1, sums to 1
  score: number; // 0..100
  detail: string; // how it was computed
}
export interface DecisionReview {
  stage: string;
  situation: string;
  choice: string;
  alternatives: string;
  opponent: string;
  outcome: string;
  concept: string;
  benchmark: string;
  regret?: string;
  lesson: string;
}
export interface Feedback {
  kind: 'strength' | 'improve';
  text: string;
}
export interface Achievement {
  id: string;
  label: string;
  description: string;
}
export interface TimelineEvent {
  t: number;
  label: string;
  kind: 'decision' | 'event' | 'outcome';
}

export function classify(score: number): string {
  if (score >= 85) return 'Grandmaster Strategist';
  if (score >= 70) return 'Strong Strategist';
  if (score >= 55) return 'Competent Manager';
  if (score >= 40) return 'Developing Strategist';
  return 'Needs a Rethink';
}

export const PERSONALITY_INFO: Record<string, { label: string; learning: boolean; description: string }> = {
  rational: { label: 'Rational Strategist', learning: false, description: 'Best-responds to its forecast of rivals\' actions (last observed play). Rule-based.' },
  aggressive: { label: 'Aggressive Competitor', learning: false, description: 'Prioritises market share: over-produces / under-prices relative to its best response. Rule-based.' },
  riskAverse: { label: 'Risk-Averse Manager', learning: false, description: 'Prefers lower volatility: produces less than its best response and avoids price wars. Rule-based.' },
  tft: { label: 'Tit-for-Tat', learning: false, description: 'Starts with price discipline, then mirrors your previous pricing behaviour. Rule-based.' },
  grim: { label: 'Grim Trigger', learning: false, description: 'Keeps price discipline until you undercut once, then prices competitively forever. Rule-based.' },
  adaptive: { label: 'Adaptive AI Strategist', learning: true, description: 'Genuine learner: Bayesian opponent-type inference on your pricing, EWMA forecasting of your output, expected-payoff maximisation with exploration.' },
  random: { label: 'Unpredictable', learning: false, description: 'Randomises between strategies (mixed behaviour). Rule-based.' },
  behavioural: { label: 'Behavioural Opponent', learning: false, description: 'Bounded rationality: anchors on past prices and over-reacts to losses (loss aversion). Rule-based.' },
};
