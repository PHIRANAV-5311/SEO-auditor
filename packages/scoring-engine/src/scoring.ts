import {
  CURRENT_RUBRIC,
  SCORING_RULES,
  type AeoScoreBreakdown,
  type FixStatus,
  type NormalizedFinding,
  type OverallScoreResult,
  type PillarKey,
  type PillarScoreResult,
  type RecommendationItem,
  type RubricVersionDefinition,
  type ScoreProjectionResult,
} from '@seo-auditor/shared';

export interface PillarAvailabilityMap {
  technical: { available: boolean; reason?: string };
  onpage: { available: boolean; reason?: string };
  speed: { available: boolean; reason?: string };
  offpage: { available: boolean; reason?: string };
}

export interface ScoringInput {
  totalPagesEvaluated: number;
  findings: NormalizedFinding[];
  pillarAvailability: PillarAvailabilityMap;
  aeoScoreBreakdown: AeoScoreBreakdown;
  rubric?: RubricVersionDefinition;
  excludedIssueFamilies?: string[];
  calculatedAt?: string;
}

const PILLAR_LABELS: Record<PillarKey, string> = {
  technical: 'Technical SEO',
  onpage: 'On-Page SEO',
  speed: 'Website Performance',
  offpage: 'Off-Page SEO',
};

const SEVERITY_PRIORITY: Record<string, number> = {
  Critical: 5,
  High: 4,
  Medium: 3,
  Low: 2,
  Informational: 1,
};

function roundOne(val: number): number {
  return Math.round(val * 10) / 10;
}

export function calculatePillarScore(params: {
  pillar: PillarKey;
  weight: number;
  available: boolean;
  unavailableReason?: string;
  totalPagesEvaluated: number;
  findings: NormalizedFinding[];
  excludedIssueFamilies: Set<string>;
}): PillarScoreResult {
  if (!params.available) {
    return {
      pillar: params.pillar,
      label: PILLAR_LABELS[params.pillar],
      weight: params.weight,
      available: false,
      unavailableReason: params.unavailableReason ?? `${PILLAR_LABELS[params.pillar]} data unavailable.`,
      score: null,
      maxPossibleScore: 100,
      deductionsApplied: 0,
      findingCount: 0,
      criticalCount: 0,
      highCount: 0,
      confidence: 'UNAVAILABLE',
      methodologyNote: 'Excluded from denominator; missing API or crawl data is never treated as zero.',
    };
  }

  const pillarFindings = params.findings.filter(
    (f) => f.category === params.pillar && !params.excludedIssueFamilies.has(f.issueFamily),
  );

  // Only verified non-heuristic findings deduct points; group by issueFamily to cap duplicate deductions
  const byFamily = new Map<string, NormalizedFinding[]>();
  for (const f of pillarFindings) {
    if (f.isHeuristic || f.confidence === 'UNAVAILABLE') continue;
    const arr = byFamily.get(f.issueFamily) ?? [];
    arr.push(f);
    byFamily.set(f.issueFamily, arr);
  }

  let totalDeduction = 0;
  const pageCount = Math.max(1, params.totalPagesEvaluated);

  // Sort families deterministically so calculation order is reproducible
  const sortedFamilies = Array.from(byFamily.keys()).sort();
  for (const family of sortedFamilies) {
    const group = byFamily.get(family)!;
    const first = group[0]!;
    const rule = SCORING_RULES[first.ruleId];
    if (!rule) continue;

    const affectedUrls = new Set(group.map((g) => g.affectedUrl));
    const prevalence = Math.min(1, affectedUrls.size / pageCount);
    const confidenceWeight = first.confidence === 'HIGH' ? 1.0 : first.confidence === 'MEDIUM' ? 0.8 : 0.5;
    const rawDeduction = rule.baseDeduction * (0.55 + 0.45 * prevalence) * confidenceWeight;
    const capped = Math.min(rule.deductionCap, rawDeduction);
    totalDeduction += capped;
  }

  const score = Math.max(0, Math.min(100, roundOne(100 - totalDeduction)));
  const criticalCount = pillarFindings.filter((f) => f.severity === 'Critical').length;
  const highCount = pillarFindings.filter((f) => f.severity === 'High').length;

  return {
    pillar: params.pillar,
    label: PILLAR_LABELS[params.pillar],
    weight: params.weight,
    available: true,
    score,
    maxPossibleScore: 100,
    deductionsApplied: roundOne(totalDeduction),
    findingCount: pillarFindings.length,
    criticalCount,
    highCount,
    confidence: pillarFindings.some((f) => f.confidence === 'MEDIUM') ? 'MEDIUM' : 'HIGH',
    methodologyNote: `Scored deterministically with family deduction caps across ${pageCount} evaluated page(s).`,
  };
}

export function calculateOverallScores(input: ScoringInput): OverallScoreResult {
  const rubric = input.rubric ?? CURRENT_RUBRIC;
  const excluded = new Set(input.excludedIssueFamilies ?? []);
  const pillars: PillarKey[] = ['technical', 'onpage', 'speed', 'offpage'];

  const pillarScores: PillarScoreResult[] = pillars.map((p) =>
    calculatePillarScore({
      pillar: p,
      weight: rubric.weights[p],
      available: input.pillarAvailability[p].available,
      unavailableReason: input.pillarAvailability[p].reason,
      totalPagesEvaluated: input.totalPagesEvaluated,
      findings: input.findings,
      excludedIssueFamilies: excluded,
    }),
  );

  const totalWeight = pillars.reduce((sum, p) => sum + rubric.weights[p], 0);
  const availablePillars = pillarScores.filter((ps) => ps.available && ps.score !== null);
  const availableWeight = availablePillars.reduce((sum, ps) => sum + ps.weight, 0);

  const coverageRatio = totalWeight > 0 ? availableWeight / totalWeight : 0;
  const measurementCoverage = Math.round(coverageRatio * 100);

  let seoHealthScore: number | null = null;
  let status: OverallScoreResult['status'] = 'Complete';
  let suppressedReason: string | undefined;

  if (coverageRatio < rubric.minimumReliabilityCoverage || availablePillars.length === 0) {
    status = 'Insufficient Data';
    suppressedReason = `Measurement coverage (${measurementCoverage}%) is below the ${Math.round(
      rubric.minimumReliabilityCoverage * 100,
    )}% reliability threshold.`;
  } else {
    const weightedSum = availablePillars.reduce((sum, ps) => sum + (ps.score ?? 0) * ps.weight, 0);
    seoHealthScore = roundOne(weightedSum / availableWeight);
    status = measurementCoverage < 100 ? 'Provisional' : 'Complete';
  }

  return {
    rubricVersion: rubric.version,
    seoHealthScore,
    measurementCoverage,
    status,
    suppressedReason,
    pillarScores,
    aeoReadinessScore: input.aeoScoreBreakdown,
    methodologyDisclaimer:
      'SEO Health Score is an internal SEO Auditor v4.0.0 rubric weighted across measured pillars. It is not an official Google score or ranking factor.',
    calculatedAt: input.calculatedAt ?? new Date().toISOString(),
  };
}

export function generatePrioritizedRecommendations(
  input: ScoringInput,
  existingFixStates: Record<string, FixStatus> = {},
): RecommendationItem[] {
  const baseline = calculateOverallScores(input);
  const baselineScore = baseline.seoHealthScore ?? 0;

  const byFamily = new Map<string, NormalizedFinding[]>();
  for (const f of input.findings) {
    const arr = byFamily.get(f.issueFamily) ?? [];
    arr.push(f);
    byFamily.set(f.issueFamily, arr);
  }

  const items: RecommendationItem[] = [];
  for (const [issueFamily, group] of byFamily.entries()) {
    const first = group[0]!;
    const rule = SCORING_RULES[first.ruleId];
    const sampleUrls = Array.from(new Set(group.map((g) => g.affectedUrl))).slice(0, 10);
    const affectedPagesCount = new Set(group.map((g) => g.affectedUrl)).size;

    // Simulate resolving ONLY this issue family using the actual scoring engine
    let expectedScoreImpact = 0;
    if (first.category !== 'aeo' && baseline.seoHealthScore !== null) {
      const simulated = calculateOverallScores({
        ...input,
        excludedIssueFamilies: [...(input.excludedIssueFamilies ?? []), issueFamily],
      });
      if (simulated.seoHealthScore !== null) {
        expectedScoreImpact = Math.max(0, roundOne(simulated.seoHealthScore - baselineScore));
      }
    }

    items.push({
      id: first.id,
      rank: 0,
      issueFamily,
      ruleId: first.ruleId,
      category: first.category,
      title: first.title,
      affectedPagesCount,
      sampleAffectedUrls: sampleUrls,
      evidenceSummary: `${first.evidence.detectedValue} (expected: ${first.evidence.expectedCondition})`,
      whyItMatters: first.description,
      recommendedFix: first.remediationGuidance,
      expectedScoreImpact,
      confidence: first.confidence,
      difficulty: rule?.difficulty ?? 'medium',
      verificationMethod: rule?.verificationMethod ?? 'Re-crawl affected URLs to confirm resolution.',
      dependencies: [],
      fixStatus: existingFixStates[issueFamily] ?? 'open',
    });
  }

  items.sort((a, b) => {
    const famA = byFamily.get(a.issueFamily)?.[0];
    const famB = byFamily.get(b.issueFamily)?.[0];
    const sevDiff = (SEVERITY_PRIORITY[famB?.severity ?? 'Low'] ?? 0) - (SEVERITY_PRIORITY[famA?.severity ?? 'Low'] ?? 0);
    if (sevDiff !== 0) return sevDiff;
    if (b.expectedScoreImpact !== a.expectedScoreImpact) return b.expectedScoreImpact - a.expectedScoreImpact;
    return b.affectedPagesCount - a.affectedPagesCount;
  });

  return items.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function simulateScoreProjection(
  input: ScoringInput,
  selectedIssueFamilies: string[],
  hasGscHistoricalData = false,
): ScoreProjectionResult {
  const current = calculateOverallScores(input);
  const uniqueSelected = Array.from(new Set(selectedIssueFamilies));

  const simulated = calculateOverallScores({
    ...input,
    excludedIssueFamilies: uniqueSelected,
  });

  const remainingFamilies = new Set(
    input.findings
      .filter((f) => !uniqueSelected.includes(f.issueFamily))
      .map((f) => f.issueFamily),
  );

  const currentScore = current.seoHealthScore;
  const projectedScore = simulated.seoHealthScore;
  const expectedImprovement =
    currentScore !== null && projectedScore !== null
      ? Math.max(0, roundOne(projectedScore - currentScore))
      : 0;

  return {
    currentScore,
    projectedScore,
    expectedImprovement,
    measurementCoverage: current.measurementCoverage,
    remainingIssueCount: remainingFamilies.size,
    selectedIssueFamilies: uniqueSelected,
    label: 'Estimated score if the selected improvements are successfully implemented.',
    disclaimer:
      'Projections are recalculated deterministically against the v4.0.0 rubric with deduction caps and coverage preserved. Marking fixes completed does not alter measured scores until verified by a fresh crawl. Ranking improvements are never guaranteed.',
    rankingProjectionNote: hasGscHistoricalData
      ? 'Historical Search Console impressions and click trends are available for opportunity correlation.'
      : 'Insufficient data for a reliable ranking projection.',
  };
}
