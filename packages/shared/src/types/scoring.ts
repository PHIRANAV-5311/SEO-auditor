import type { ConfidenceLevel, FindingSeverity, PillarKey, FixStatus } from './audit.js';

export interface RubricVersionDefinition {
  version: string;
  effectiveDate: string;
  description: string;
  weights: Record<PillarKey, number>;
  minimumReliabilityCoverage: number;
}

export const CURRENT_RUBRIC: RubricVersionDefinition = {
  version: '4.0.0',
  effectiveDate: '2026-01-01',
  description: 'SEO Auditor V4 internal auditing rubric (not an official Google ranking score)',
  weights: {
    technical: 0.3,
    onpage: 0.3,
    speed: 0.2,
    offpage: 0.2,
  },
  minimumReliabilityCoverage: 0.5,
};

export interface ScoringRuleDefinition {
  ruleId: string;
  ruleVersion: string;
  issueFamily: string;
  category: PillarKey | 'aeo';
  title: string;
  description: string;
  severity: FindingSeverity;
  baseDeduction: number;
  deductionCap: number;
  applicabilityCondition: string;
  evidenceRequirement: string;
  remediationGuidance: string;
  difficulty: 'low' | 'medium' | 'high';
  verificationMethod: string;
  isHeuristic: boolean;
}

export interface FindingEvidenceRecord {
  url: string;
  detectedValue: string;
  expectedCondition: string;
  htmlElement?: string;
  responseHeaders?: Record<string, string>;
  apiSource?: string;
  screenshotKey?: string;
  rawSnapshotKey?: string;
  renderedSnapshotKey?: string;
}

export interface NormalizedFinding {
  id: string;
  ruleId: string;
  ruleVersion: string;
  issueFamily: string;
  category: PillarKey | 'aeo';
  title: string;
  description: string;
  severity: FindingSeverity;
  confidence: ConfidenceLevel;
  confidenceExplanation: string;
  detectionMethod: string;
  source: string;
  isHeuristic: boolean;
  affectedUrl: string;
  evidence: FindingEvidenceRecord;
  remediationGuidance: string;
  timestamp: string;
}

export interface PillarScoreResult {
  pillar: PillarKey;
  label: string;
  weight: number;
  available: boolean;
  unavailableReason?: string;
  score: number | null;
  maxPossibleScore: number;
  deductionsApplied: number;
  findingCount: number;
  criticalCount: number;
  highCount: number;
  confidence: ConfidenceLevel;
  methodologyNote: string;
}

export interface OverallScoreResult {
  rubricVersion: string;
  seoHealthScore: number | null;
  measurementCoverage: number; // 0 to 100
  status: 'Complete' | 'Provisional' | 'Insufficient Data';
  suppressedReason?: string;
  pillarScores: PillarScoreResult[];
  aeoReadinessScore: AeoScoreBreakdown;
  methodologyDisclaimer: string;
  calculatedAt: string;
}

export interface AeoSubscore {
  key: 'technical_accessibility' | 'structured_data' | 'entity_consistency' | 'content_extractability';
  label: string;
  score: number;
  maxScore: number;
  confidence: ConfidenceLevel;
  isHeuristic: boolean;
  details: string[];
}

export interface AeoScoreBreakdown {
  score: number;
  confidence: ConfidenceLevel;
  subscores: AeoSubscore[];
  methodologyNote: string;
  disclaimer: string;
}

export interface RecommendationItem {
  id: string;
  rank: number;
  issueFamily: string;
  ruleId: string;
  category: PillarKey | 'aeo';
  title: string;
  affectedPagesCount: number;
  sampleAffectedUrls: string[];
  evidenceSummary: string;
  whyItMatters: string;
  recommendedFix: string;
  expectedScoreImpact: number;
  confidence: ConfidenceLevel;
  difficulty: 'low' | 'medium' | 'high';
  verificationMethod: string;
  dependencies: string[];
  fixStatus: FixStatus;
}

export interface ScoreProjectionResult {
  currentScore: number | null;
  projectedScore: number | null;
  expectedImprovement: number;
  measurementCoverage: number;
  remainingIssueCount: number;
  selectedIssueFamilies: string[];
  label: string;
  disclaimer: string;
  rankingProjectionNote: string;
}
