import { existsSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type {
  AuditConfig,
  CrawlCoverageSummary,
  NormalizedFinding,
  OverallScoreResult,
  RecommendationItem,
  ScoreProjectionResult,
} from '@seo-auditor/shared';

export interface PdfReportInput {
  auditId: string;
  targetUrl: string;
  auditDateIso: string;
  config: AuditConfig;
  coverage: CrawlCoverageSummary;
  scores: OverallScoreResult;
  projection: ScoreProjectionResult;
  recommendations: RecommendationItem[];
  findings: NormalizedFinding[];
  aiVisibilityMessage: string;
  missingDataNotes: string[];
  providerNotes: string[];
}

export async function generateAuditPdfBuffer(input: PdfReportInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, bottom: 48, left: 48, right: 48 },
      info: {
        Title: `CERBOVANT Report - ${input.targetUrl}`,
        Author: 'CERBOVANT V4',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const drawHeading = (text: string) => {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(14).fillColor('#01122D').text(text);
      doc.moveTo(48, doc.y + 2).lineTo(547, doc.y + 2).strokeColor('#CDCDCC').lineWidth(0.75).stroke();
      doc.moveDown(0.5);
    };

    // Header Banner (Logo Navy #01122D + Guardian Blue #2A9DED + Silver Mist #CDCDCC)
    doc.rect(0, 0, 595.28, 96).fill('#01122D');
    const __pdfDir = dirname(fileURLToPath(import.meta.url));
    const logoCandidates = [
      resolvePath(process.cwd(), 'brand/cerbovant-logo.png'),
      resolvePath(__pdfDir, '../../../brand/cerbovant-logo.png'),
      resolvePath(__pdfDir, '../../../../brand/cerbovant-logo.png'),
    ];
    const logoPath = logoCandidates.find((p) => existsSync(p));
    let titleX = 48;
    if (logoPath) {
      doc.rect(48, 22, 52, 52).fill('#01122D');
      doc.image(logoPath, 48, 22, { fit: [52, 52], align: 'center', valign: 'center' });
      titleX = 110;
    }
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#2A9DED').text('CERBOVANT', titleX, 26);
    doc.font('Helvetica').fontSize(10).fillColor('#F5F7FA').text('Website SEO & AI Search Readiness Report', titleX, 52);
    doc.font('Helvetica').fontSize(9).fillColor('#CDCDCC').text(`Audit ID: ${input.auditId}`, 350, 30, { align: 'right', width: 197 });
    doc.text(`Generated: ${input.auditDateIso}`, 350, 46, { align: 'right', width: 197 });
    doc.text(`Rubric Version: v${input.scores.rubricVersion}`, 350, 62, { align: 'right', width: 197 });

    doc.y = 114;
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#01122D').text(`Target Website: ${input.targetUrl}`);
    doc.font('Helvetica').fontSize(9.5).fillColor('#1A3344').text(
      `Profile: ${input.config.deviceProfile} | Scope: ${input.config.scopePolicy} | Max Pages: ${input.config.maxPages} | Rendering: ${input.config.enableRendering ? 'Chromium Enabled' : 'Disabled'}`,
    );

    // Executive Scorecard
    drawHeading('1. Executive Scorecard');
    const currentScoreText = input.scores.seoHealthScore !== null ? `${input.scores.seoHealthScore}/100` : 'Suppressed (Insufficient Coverage)';
    const projectedText = input.projection.projectedScore !== null ? `${input.projection.projectedScore}/100` : 'N/A';

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A');
    doc.text(`Current SEO Health Score: ${currentScoreText}   (${input.scores.status})`);
    doc.text(`Projected SEO Health Score: ${projectedText}   (+${input.projection.expectedImprovement} pts if top recommendations resolved)`);
    doc.text(`Measurement Coverage: ${input.scores.measurementCoverage}%`);
    doc.text(`AEO Readiness Score (Independent): ${input.scores.aeoReadinessScore.score}/100 (${input.scores.aeoReadinessScore.confidence} confidence)`);
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(9).fillColor('#334155').text(`AI Search Visibility: ${input.aiVisibilityMessage}`);
    doc.text(input.scores.methodologyDisclaimer);

    // Crawl Coverage
    drawHeading('2. Crawl Coverage & Completeness');
    doc.font('Helvetica').fontSize(10).fillColor('#1E293B');
    doc.text(
      `Discovered URLs: ${input.coverage.totalDiscovered} | Fetched: ${input.coverage.fetchedCount} | Rendered (Chromium): ${input.coverage.renderedCount} | Robots-Blocked: ${input.coverage.robotsBlockedCount} | Failed: ${input.coverage.failedCount} | Skipped: ${input.coverage.skippedCount} | Coverage: ${input.coverage.coveragePercentage}%`,
    );
    if (input.coverage.detailed) {
      const d = input.coverage.detailed;
      doc.fontSize(9).fillColor('#334155').text(
        `HTML Analysis: ${d.htmlAnalysis.fetchedHtmlResponses} fetched HTML -> ${d.htmlAnalysis.eligibleHtml200Pages} eligible 200 HTML -> ${d.htmlAnalysis.analyzedHtmlPages} analyzed | Rendering Coverage: ${d.rendering.successfulRenders}/${d.rendering.eligibleRenderingCandidates} (${d.rendering.renderingCoveragePercentage}%) | Documents Checked: ${d.documentsAndAssets.checkedDocuments}/${d.documentsAndAssets.discoveredDocuments} | Assets Checked: ${d.documentsAndAssets.checkedAssets}/${d.documentsAndAssets.discoveredAssets} | Invariants Passed: ${d.invariantsPassed}`,
      );
    }
    if (input.scores.findingSummary) {
      const fs = input.scores.findingSummary;
      doc.fontSize(9).fillColor('#334155').text(
        `Findings Summary: ${fs.uniqueIssueGroups} unique issue group(s), ${fs.uniqueAffectedPages} unique affected page(s), ${fs.rawOccurrences} raw occurrence(s) (Critical: ${fs.criticalFindings}, High: ${fs.highFindings}, Medium: ${fs.mediumFindings}, Low: ${fs.lowFindings}, Unverified: ${fs.unverifiedObservations})`,
      );
    }
    if (input.coverage.isPartial) {
      doc.fillColor('#B45309').text('Notice: Crawl reached configured page limit or skipped URLs; coverage is partial.');
    }

    // Five Pillars
    drawHeading('3. Pillar Breakdown');
    for (const pillar of input.scores.pillarScores) {
      const scoreLabel = pillar.available && pillar.score !== null ? `${pillar.score}/100` : `Unavailable (${pillar.unavailableReason ?? 'not configured'})`;
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text(
        `${pillar.label} (Weight ${Math.round(pillar.weight * 100)}%): ${scoreLabel}`,
      );
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text(
        `Findings: ${pillar.findingCount} (Critical: ${pillar.criticalCount}, High: ${pillar.highCount}) | Confidence: ${pillar.confidence} | ${pillar.methodologyNote}`,
      );
      doc.moveDown(0.25);
    }

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text(
      `AEO Readiness Breakdown (Separate from Traditional SEO Score): ${input.scores.aeoReadinessScore.score}/100`,
    );
    for (const sub of input.scores.aeoReadinessScore.subscores) {
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text(
        `  - ${sub.label}: ${sub.score}/${sub.maxScore} (${sub.confidence}${sub.isHeuristic ? ', Heuristic' : ''})`,
      );
    }

    // Top 5 Prioritized Recommendations
    drawHeading('4. Top Prioritized Recommendations');
    const top5 = input.recommendations.slice(0, 5);
    if (top5.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#1E293B').text('No actionable recommendations generated.');
    } else {
      for (const rec of top5) {
        if (doc.y > 690) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text(
          `#${rec.rank} [${rec.category.toUpperCase()}] ${rec.title} (+${rec.expectedScoreImpact} pts est.)`,
        );
        doc.font('Helvetica').fontSize(9).fillColor('#334155');
        doc.text(`Affected Pages: ${rec.affectedPagesCount} | Confidence: ${rec.confidence} | Difficulty: ${rec.difficulty}`);
        doc.text(`Evidence: ${rec.evidenceSummary}`);
        doc.text(`Recommended Fix: ${rec.recommendedFix}`);
        doc.text(`Verification: ${rec.verificationMethod}`);
        doc.moveDown(0.35);
      }
    }

    // Critical & High Issues Sample
    drawHeading('5. Critical & High-Priority Evidence Sample');
    const highIssues = input.findings.filter((f) => f.severity === 'Critical' || f.severity === 'High').slice(0, 15);
    if (highIssues.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#1E293B').text('Zero Critical or High severity findings detected.');
    } else {
      for (const f of highIssues) {
        if (doc.y > 700) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(f.severity === 'Critical' ? '#BE185D' : '#0F172A').text(
          `[${f.severity}] ${f.title} (${f.confidence})`,
        );
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(
          `URL: ${f.affectedUrl} | Detected: ${f.evidence.detectedValue} | Expected: ${f.evidence.expectedCondition}`,
        );
        doc.moveDown(0.2);
      }
    }

    // Missing Data & Methodology
    if (doc.y > 650) doc.addPage();
    drawHeading('6. Missing Data, Methodology & Providers');
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    for (const note of input.missingDataNotes) {
      doc.text(`• ${note}`);
    }
    for (const prov of input.providerNotes) {
      doc.text(`• ${prov}`);
    }
    doc.moveDown(0.3);
    doc.text(input.projection.disclaimer);

    doc.end();
  });
}
