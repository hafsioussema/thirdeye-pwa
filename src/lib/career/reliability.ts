export type ReliabilitySignals = {
  attended: number;
  scheduled: number;
  onTime: number;
  incidents: number;
  ratingAvg: number;
  ratingCount: number;
};

export type ReliabilityResult = {
  score: number;
  basis: 'full' | 'ratings_only';
};

const WEIGHTS = {
  attendance: 0.35,
  punctuality: 0.25,
  incidents: 0.2,
  ratings: 0.2,
} as const;

function clamp(value: number, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function ratingsScore({ ratingAvg, ratingCount }: Pick<ReliabilitySignals, 'ratingAvg' | 'ratingCount'>) {
  return ratingCount > 0 ? clamp((ratingAvg / 5) * 100) : 0;
}

export function computeReliability(signals: Partial<ReliabilitySignals>): ReliabilityResult {
  const ratingScore = ratingsScore({ ratingAvg: signals.ratingAvg ?? 0, ratingCount: signals.ratingCount ?? 0 });
  if (signals.attended === undefined || signals.scheduled === undefined || signals.onTime === undefined || signals.incidents === undefined) {
    return { score: ratingScore, basis: 'ratings_only' };
  }

  const attendanceScore = signals.scheduled > 0 ? clamp((signals.attended / signals.scheduled) * 100) : 100;
  const punctualityScore = signals.attended > 0 ? clamp((signals.onTime / signals.attended) * 100) : signals.scheduled > 0 ? 0 : 100;
  const incidentScore = clamp(100 - Math.max(0, signals.incidents) * 20);
  const score =
    attendanceScore * WEIGHTS.attendance +
    punctualityScore * WEIGHTS.punctuality +
    incidentScore * WEIGHTS.incidents +
    ratingScore * WEIGHTS.ratings;

  return { score: clamp(score), basis: 'full' };
}
