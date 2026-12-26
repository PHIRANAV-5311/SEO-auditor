'use client';

import { useState } from 'react';
import { CheckCircle2, Download, Eye, FileText, X } from 'lucide-react';
import { useTheme } from '@/components/Providers';
import { ScoreGauge } from '@/components/ScoreGauge';
import { SeonexaCubeMark } from '@/components/SeonexaLogo';
import type { PillarRow } from '@/components/DashboardHeroSection';

export function AuditReportPreview({
  targetUrl,
  createdAt,
  rubricVersion,
  measurementCoverage,
  scoreStatus,
  suppressedReason,
  seoHealthScore,
  aeoReadinessScore,
  pillars,
  pdfAvailable,
  pdfHref,
  onPreviewClick,
}: {
  targetUrl: string;
  createdAt: string;
  rubricVersion?: string;
  measurementCoverage?: number;
  scoreStatus?: string;
  suppressedReason?: string | null;
  seoHealthScore: number | null;
  aeoReadinessScore: number;
  pillars: PillarRow[];
  pdfAvailable: boolean;
  pdfHref: string;
  onPreviewClick: () => void;
}) {
  const { palette, theme } = useTheme();
  const [downloaded, setDownloaded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const bulletColors = ['#16E6A0', '#00D9FF', '#FFAA35', '#168BFF'];

  return (
    <>
      <div className="seonexa-card seonexa-card-interactive rounded-2xl p-5 flex flex-col justify-between space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4" style={{ color: palette.cyan }} aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                SEO Audit Report
              </h3>
              <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                Comprehensive SEO &amp; AI Readiness Analysis
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:border-[var(--accent-cyan)]"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Preview
            </button>
            {pdfAvailable && (
              <a
                href={pdfHref}
                onClick={() => {
                  setDownloaded(true);
                  setTimeout(() => setDownloaded(false), 1800);
                }}
                className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition"
              >
                {downloaded ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                {downloaded ? 'Downloading' : 'Download PDF'}
              </a>
            )}
          </div>
        </div>

        {/* Light Paper Document Sheet Preview (Panel 5 Reference) */}
        <div
          className="relative overflow-hidden rounded-xl border p-5 space-y-4 shadow-md"
          style={{
            borderColor: 'var(--border-subtle)',
            background:
              theme === 'dark'
                ? 'linear-gradient(140deg, #F8FAFC 0%, #EDF5FE 58%, #D9EEFB 100%)'
                : 'linear-gradient(140deg, #FFFFFF 0%, #F1F7FE 60%, #E0EFFB 100%)',
            color: '#0F172A',
          }}
        >
          <svg viewBox="0 0 380 150" className="pointer-events-none absolute right-0 bottom-0 w-72 opacity-65" aria-hidden="true">
            <path d="M0,120 C110,45 210,125 380,18 L380,150 L0,150 Z" fill="#00D9FF" fillOpacity="0.24" />
            <path d="M40,145 C140,65 240,115 380,45 L380,150 Z" fill="#168BFF" fillOpacity="0.22" />
            <path d="M90,150 C180,95 270,130 380,75 L380,150 Z" fill="#8657FF" fillOpacity="0.22" />
          </svg>

          <div className="relative z-10">
            <div className="inline-flex items-center gap-1.5">
              <SeonexaCubeMark size={18} />
              <span className="font-display text-xs font-extrabold tracking-wider text-[#0B2240]">CERBOVANT</span>
            </div>
            <div className="font-display text-lg font-extrabold text-[#0F172A] mt-1">SEO Audit Report</div>
            <div className="font-mono text-[11px] font-medium text-[#334155] truncate max-w-[260px]">{targetUrl}</div>
            <div className="text-[10px] text-[#64748B]">Audit Date: {new Date(createdAt).toLocaleDateString()}</div>
          </div>

          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-1">
            <div className="sm:col-span-5 flex flex-col items-center">
              <ScoreGauge
                score={seoHealthScore}
                label="Overall Score"
                accentColor="#0E9F6E"
                size={98}
                textColor="#0F172A"
                trackColor="rgba(15, 23, 42, 0.14)"
              />
            </div>

            <div className="sm:col-span-7 space-y-2 text-xs">
              {pillars.map((p, idx) => (
                <div key={p.pillar} className="flex items-center justify-between border-b border-slate-200/80 pb-1">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E293B]">
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: bulletColors[idx % bulletColors.length] }} />
                    {p.label}
                  </span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    {p.available && p.score !== null ? `${p.score}/100` : 'N/A'}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-0.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#6D3DF2]">
                  <span className="h-2 w-2 rounded-full bg-[#8657FF] shrink-0" />
                  AEO Readiness
                </span>
                <span className="font-mono font-bold text-[#6D3DF2]">{Math.round(aeoReadinessScore)}/100</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Report & Methodology Preview Dialog */}
      {previewOpen && (
        <div role="dialog" aria-modal="true" aria-label="SEO Audit Report Preview" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="seonexa-card w-full max-w-2xl rounded-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <SeonexaCubeMark size={20} />
                <h4 className="font-display text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Audit Report Summary &amp; Rubric Disclosure
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close report preview"
                className="rounded-lg border p-1.5"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="seonexa-subcard rounded-xl p-3">
                <div style={{ color: 'var(--text-secondary)' }}>Overall Score</div>
                <div className="font-display text-xl font-bold mt-1" style={{ color: palette.green }}>
                  {seoHealthScore !== null ? `${seoHealthScore}/100` : 'Suppressed'}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3">
                <div style={{ color: 'var(--text-secondary)' }}>Measurement Coverage</div>
                <div className="font-display text-xl font-bold mt-1" style={{ color: palette.cyan }}>
                  {measurementCoverage !== undefined ? `${measurementCoverage}%` : '—'}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3 col-span-2 sm:col-span-1">
                <div style={{ color: 'var(--text-secondary)' }}>Status</div>
                <div className="font-mono text-sm font-bold mt-1 uppercase" style={{ color: palette.violet }}>
                  {scoreStatus ?? 'measured'}
                </div>
              </div>
            </div>

            {suppressedReason && (
              <div className="rounded-xl border p-3 text-xs" style={{ borderColor: palette.orange, color: palette.orange }}>
                {suppressedReason}
              </div>
            )}

            <div className="seonexa-subcard rounded-xl p-4 space-y-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Deterministic Rubric v{rubricVersion ?? '5.0.0'}
              </div>
              <p>
                PDF figures match persisted database measurements across Technical SEO, On-Page SEO, Website Speed, Off-Page Backlinks, and AEO Readiness. Unavailable integrations never trigger artificial deductions.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(false);
                  onPreviewClick();
                }}
                className="rounded-xl border px-3.5 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                Inspect Engine Tabs
              </button>
              {pdfAvailable && (
                <a href={pdfHref} className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold">
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
