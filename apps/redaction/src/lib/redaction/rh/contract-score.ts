import {
  evaluateScores, JOURNALIST_GRID, JOURNALIST_SCORE_MAXIMA, journalistAmountForScore,
  type ScoreGrid, type ScoreKey,
} from './score-grids';

export const CONTRACT_SCORE_MAXIMA = JOURNALIST_SCORE_MAXIMA;
export type ContractScoreKey = Extract<ScoreKey, 'youtube' | 'quality' | 'production' | 'interviews'>;
export type ContractScoreInput = Record<ContractScoreKey, number>;
export type ContractScoreNotes = Record<ContractScoreKey, string>;
export type ContractEvaluationResult = {
  scores: ContractScoreInput;
  notes: ContractScoreNotes;
  total: number;
  amountMinor: string;
  currency: 'USD';
};

export function contractAmountForScore(score: number): string | null {
  return journalistAmountForScore(score);
}

export function validateContractEvaluation(value: unknown, grid: ScoreGrid = JOURNALIST_GRID): ContractEvaluationResult | null {
  const result = evaluateScores(grid, value);
  if (!result) return null;
  return {
    scores: result.scores as ContractScoreInput,
    notes: result.notes as ContractScoreNotes,
    total: result.total,
    amountMinor: result.amountMinor,
    currency: result.currency,
  };
}
