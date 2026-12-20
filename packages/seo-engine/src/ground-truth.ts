export interface GroundTruthCheckInput {
  url: string;
  checkName: string;
  level: 'html_check' | 'issue_level';
  expectedResult: boolean;
  actualResult: boolean;
  verificationMethod: string;
  evidence: string;
}

export interface GroundTruthEvaluatedRecord extends GroundTruthCheckInput {
  outcome: 'TP' | 'FP' | 'TN' | 'FN';
}

export interface GroundTruthMetricsSummary {
  sampleSize: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  wilson95PrecisionCI: { lower: number; upper: number };
  sufficientForSiteWideClaim: boolean;
  confidenceLimitation: string;
}

function wilsonInterval(successes: number, total: number, z = 1.959964): { lower: number; upper: number } {
  if (total === 0) return { lower: 0, upper: 0 };
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = p + z2 / (2 * total);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
  return {
    lower: Math.max(0, Math.round(((center - margin) / denom) * 1000) / 1000),
    upper: Math.min(1, Math.round(((center + margin) / denom) * 1000) / 1000),
  };
}

function summarizeRecords(records: GroundTruthEvaluatedRecord[]): GroundTruthMetricsSummary {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const r of records) {
    if (r.outcome === 'TP') tp++;
    else if (r.outcome === 'FP') fp++;
    else if (r.outcome === 'TN') tn++;
    else fn++;
  }
  const sampleSize = records.length;
  const posPred = tp + fp;
  const posTruth = tp + fn;
  const precision = posPred > 0 ? Math.round((tp / posPred) * 10000) / 10000 : 1;
  const recall = posTruth > 0 ? Math.round((tp / posTruth) * 10000) / 10000 : 1;
  const f1 = precision + recall > 0 ? Math.round(((2 * precision * recall) / (precision + recall)) * 10000) / 10000 : 0;
  const accuracy = sampleSize > 0 ? Math.round(((tp + tn) / sampleSize) * 10000) / 10000 : 0;
  const wilson95PrecisionCI = wilsonInterval(tp, posPred);
  const sufficientForSiteWideClaim = posPred >= 60 && wilson95PrecisionCI.lower >= 0.95;

  const confidenceLimitation = sufficientForSiteWideClaim
    ? 'Sample meets >= 60 positive predictions with 95% Wilson CI lower bound >= 0.95.'
    : `Small validation sample (n=${sampleSize}, positivePredictions=${posPred}, 95% CI [${wilson95PrecisionCI.lower}, ${wilson95PrecisionCI.upper}]); do not generalize as proof of 100% website-wide accuracy.`;

  return {
    sampleSize,
    tp,
    fp,
    tn,
    fn,
    precision,
    recall,
    f1,
    accuracy,
    wilson95PrecisionCI,
    sufficientForSiteWideClaim,
    confidenceLimitation,
  };
}

export function evaluateGroundTruthChecks(inputs: GroundTruthCheckInput[]): {
  records: GroundTruthEvaluatedRecord[];
  htmlCheckMetrics: GroundTruthMetricsSummary;
  issueLevelMetrics: GroundTruthMetricsSummary;
} {
  const records: GroundTruthEvaluatedRecord[] = inputs.map((item) => {
    const outcome: GroundTruthEvaluatedRecord['outcome'] =
      item.actualResult && item.expectedResult
        ? 'TP'
        : item.actualResult && !item.expectedResult
          ? 'FP'
          : !item.actualResult && item.expectedResult
            ? 'FN'
            : 'TN';
    return { ...item, outcome };
  });

  return {
    records,
    htmlCheckMetrics: summarizeRecords(records.filter((r) => r.level === 'html_check')),
    issueLevelMetrics: summarizeRecords(records.filter((r) => r.level === 'issue_level')),
  };
}
