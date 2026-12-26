import type {
  ConfidenceLevel,
  EvidenceProvenance,
  FindingSeverity,
  LinkVerificationStatus,
  PillarKey,
  FixStatus,
  StatusSource,
} from './audit.js';

export interface RubricVersionDefinition {
  version: string;
  effectiveDate: string;
  description: string;
  weights: Record<PillarKey, number>;
  minimumReliabilityCoverage: number;
}

export const RUBRIC_V4: RubricVersionDefinition = {
  version: '4.0.0',
  effectiveDate: '2026-01-01',
  description: 'CERBOVANT V4 internal auditing rubric (not an official Google ranking score)',
  weights: {
    technical: 0.3,
    onpage: 0.3,
    speed: 0.2,
    offpage: 0.2,
  },
  minimumReliabilityCoverage: 0.5,
};

export const RUBRIC_V5: RubricVersionDefinition = {
  version: '5.0.0',
  effectiveDate: '2026-12-12',
  description:
    'CERBOVANT V5 precision-hardened auditing rubric with provenance, resource isolation, and root-cause grouping (not an official Google ranking score)',
  weights: {
    technical: 0.3,
    onpage: 0.3,
    speed: 0.2,
    offpage: 0.2,
  },
  minimumReliabilityCoverage: 0.5,
};

export const RUBRIC_VERSIONS: Record<string, RubricVersionDefinition> = {
  '4.0.0': RUBRIC_V4,
  '5.0.0': RUBRIC_V5,
};

export const CURRENT_RUBRIC: RubricVersionDefinition = RUBRIC_V5;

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
  targetUrl?: string;
  httpMethod?: 'GET' | 'HEAD';
  statusCode?: number;
  statusSource?: StatusSource;
  verificationStatus?: LinkVerificationStatus;
  detectedValue: string;
  expectedCondition: string;
  htmlElement?: string;
  responseHeaders?: Record<string, string>;
  apiSource?: string;
  screenshotKey?: string;
  rawSnapshotKey?: string;
  renderedSnapshotKey?: string;
  sourcePagesSample?: string[];
  uniqueSourcePagesCount?: number;
  rawOccurrencesCount?: number;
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
  provenance?: EvidenceProvenance;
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
  uniqueIssueGroupsCount?: number;
  rawOccurrencesCount?: number;
  criticalCount: number;
  highCount: number;
  confidence: ConfidenceLevel;
  coverageNote?: string;
  methodologyNote: string;
}

export interface FindingSummaryCounts {
  uniqueIssueGroups: number;
  uniqueAffectedPages: number;
  rawOccurrences: number;
  criticalFindings: number;
  highFindings: number;
  mediumFindings: number;
  lowFindings: number;
  informationalFindings: number;
  unverifiedObservations: number;
}

export interface DeductionLedgerEntry {
  ruleId: string;
  issueFamily: string;
  category: PillarKey;
  uniqueAffectedPages: number;
  rawOccurrences: number;
  deductionApplied: number;
  cap: number;
  confidence: ConfidenceLevel;
}

export interface OverallScoreResult {
  rubricVersion: string;
  seoHealthScore: number | null;
  measurementCoverage: number; // 0 to 100
  status: 'Complete' | 'Provisional' | 'Insufficient Data';
  suppressedReason?: string;
  pillarScores: PillarScoreResult[];
  aeoReadinessScore: AeoScoreBreakdown;
  findingSummary?: FindingSummaryCounts;
  deductionLedger?: DeductionLedgerEntry[];
  methodologyDisclaimer: string;
  calculatedAt: string;
}

export interface AeoSubscore {
  key: 'technical_accessibility' | 'structured_data' | 'entity_consistency' | 'content_extractability';
  label: string;
  score: number;
  maxScore: number;
  evaluatedPagesCount?: number;
  confidence: ConfidenceLevel;
  isHeuristic: boolean;
  details: string[];
}

export interface AeoPageEvidence {
  url: string;
  evaluated: boolean;
  hasSchema: boolean;
  hasEntityOrgOrWebsite: boolean;
  hasAttribution: boolean;
  hasQuestionHeading: boolean;
  hasFactualNumbers: boolean;
  extractabilityPoints: number;
  explanations: string[];
}

export interface AeoScoreBreakdown {
  score: number;
  confidence: ConfidenceLevel;
  evaluatedPagesCount?: number;
  isProvisionalSample?: boolean;
  subscores: AeoSubscore[];
  pageEvidence?: AeoPageEvidence[];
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
  rawOccurrencesCount?: number;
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
