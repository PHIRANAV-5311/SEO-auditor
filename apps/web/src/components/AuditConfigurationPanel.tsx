'use client';

import { useState } from 'react';
import { ArrowRight, RotateCcw, Settings } from 'lucide-react';
import { useTheme } from '@/components/Providers';

export type PageLimit = 100 | 500 | 2000 | 10000;
export type ConfigTab = 'crawl' | 'scope' | 'advanced';

export interface AuditConfigValues {
  maxPages: PageLimit;
  maxDepth: number;
  requestTimeoutMs: number;
  renderTimeoutMs: number;
  concurrency: number;
  scopePolicy: 'same_origin' | 'same_registrable_domain' | 'approved_subdomains';
  includePatterns: string;
  excludePatterns: string;
  deviceProfile: 'mobile' | 'desktop';
  maxRenderPages: number;
}

export function AuditConfigurationPanel({
  values,
  onChange,
  onReset,
  onSubmitAudit,
  submitting,
  isSignedIn,
  isAdmin,
}: {
  values: AuditConfigValues;
  onChange: (next: Partial<AuditConfigValues>) => void;
  onReset: () => void;
  onSubmitAudit: () => void;
  submitting: boolean;
  isSignedIn: boolean;
  isAdmin: boolean;
}) {
  const { palette } = useTheme();
  const [configTab, setConfigTab] = useState<ConfigTab>('crawl');

  return (
    <div className="seonexa-card rounded-2xl overflow-hidden">
      {/* Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg border"
            style={{ borderColor: 'rgba(0, 217, 255, 0.35)', backgroundColor: 'rgba(0, 217, 255, 0.12)' }}
          >
            <Settings className="h-4 w-4" style={{ color: palette.cyan }} aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Audit Configuration
            </h2>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Customize your crawl settings for a deeper analysis
            </p>
          </div>
        </div>
      </div>

      {/* Left Tab Nav + Side-by-Side Form Controls (Panel 6 Reference) */}
      <div className="grid grid-cols-1 md:grid-cols-12">
        <div
          className="md:col-span-3 border-b md:border-b-0 md:border-r p-3 space-y-1 text-xs"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)' }}
          role="tablist"
          aria-label="Audit configuration sections"
        >
          {[
            { id: 'crawl', label: 'Crawl Settings' },
            { id: 'scope', label: 'Scope & URLs' },
            { id: 'advanced', label: 'Advanced' },
          ].map((tab) => {
            const active = configTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setConfigTab(tab.id as ConfigTab)}
                className="w-full text-left rounded-xl px-3.5 py-2.5 font-medium transition border"
                style={{
                  borderColor: active ? 'rgba(0, 217, 255, 0.38)' : 'transparent',
                  backgroundColor: active ? 'rgba(0, 217, 255, 0.12)' : 'transparent',
                  color: active ? palette.cyan : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="md:col-span-9 p-5 text-xs space-y-5">
          {configTab === 'crawl' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <div className="font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>
                    Crawl Limits
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {([100, 500, 2000, 10000] as const).map((limit) => {
                      const active = values.maxPages === limit;
                      return (
                        <button
                          key={limit}
                          type="button"
                          onClick={() => onChange({ maxPages: limit })}
                          className="rounded-lg border py-2 font-mono text-xs font-semibold transition"
                          style={{
                            borderColor: active ? palette.cyan : 'var(--border-subtle)',
                            backgroundColor: active ? 'rgba(0, 217, 255, 0.16)' : 'var(--bg-elevated)',
                            color: active ? palette.cyan : 'var(--text-primary)',
                          }}
                        >
                          {limit.toLocaleString()}
                        </button>
                      );
                    })}
                  </div>
                  {!isSignedIn && (
                    <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Guest sessions support up to 500 HTML pages; registered accounts support up to 10,000 pages.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Max Depth</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={values.maxDepth}
                      onChange={(e) => onChange({ maxDepth: Number(e.target.value) })}
                      className="w-full rounded-lg border px-2.5 py-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Concurrency</label>
                    <input
                      type="number"
                      min={1}
                      max={isAdmin ? 25 : 15}
                      value={values.concurrency}
                      onChange={(e) => onChange({ concurrency: Number(e.target.value) })}
                      className="w-full rounded-lg border px-2.5 py-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Timeout (HTTP ms)</label>
                    <input
                      type="number"
                      min={2000}
                      max={60000}
                      step={1000}
                      value={values.requestTimeoutMs}
                      onChange={(e) => onChange({ requestTimeoutMs: Number(e.target.value) })}
                      className="w-full rounded-lg border px-2.5 py-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Render Timeout (ms)</label>
                    <input
                      type="number"
                      min={5000}
                      max={60000}
                      step={1000}
                      value={values.renderTimeoutMs}
                      onChange={(e) => onChange({ renderTimeoutMs: Number(e.target.value) })}
                      className="w-full rounded-lg border px-2.5 py-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Device Profile</label>
                  <select
                    value={values.deviceProfile}
                    onChange={(e) => onChange({ deviceProfile: e.target.value as 'mobile' | 'desktop' })}
                    className="w-full rounded-lg border px-2.5 py-2"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                  >
                    <option value="mobile">Mobile (Smartphone)</option>
                    <option value="desktop">Desktop (1440x900)</option>
                  </select>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="space-y-2">
                  <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Scope</div>
                  {[
                    { val: 'same_origin', label: 'same_origin' },
                    { val: 'same_registrable_domain', label: 'same_registrable_domain' },
                    { val: 'approved_subdomains', label: 'approved_subdomains' },
                  ].map((opt) => (
                    <label
                      key={opt.val}
                      className="flex items-center gap-2.5 rounded-xl border px-3 py-2 cursor-pointer transition"
                      style={{
                        borderColor: values.scopePolicy === opt.val ? palette.cyan : 'var(--border-subtle)',
                        backgroundColor: values.scopePolicy === opt.val ? 'rgba(0, 217, 255, 0.08)' : 'var(--bg-primary)',
                      }}
                    >
                      <input
                        type="radio"
                        name="scopePolicyCrawlTab"
                        checked={values.scopePolicy === opt.val}
                        onChange={() => onChange({ scopePolicy: opt.val as AuditConfigValues['scopePolicy'] })}
                        className="accent-[#00D9FF]"
                      />
                      <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{opt.label}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-2.5">
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>Patterns</div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Include:</label>
                    <input
                      type="text"
                      placeholder="/blog/*, /docs/*"
                      value={values.includePatterns}
                      onChange={(e) => onChange({ includePatterns: e.target.value })}
                      className="w-full rounded-lg border px-2.5 py-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                    />
                  </div>
                  <div>
                    <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Exclude:</label>
                    <input
                      type="text"
                      placeholder="/admin/*, /cart/*"
                      value={values.excludePatterns}
                      onChange={(e) => onChange({ excludePatterns: e.target.value })}
                      className="w-full rounded-lg border px-2.5 py-2"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {configTab === 'scope' && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Scope Policy</div>
                {[
                  { val: 'same_origin', label: 'same_origin', desc: 'Crawl submitted origin only' },
                  { val: 'same_registrable_domain', label: 'same_registrable_domain', desc: 'Include domain subdomains' },
                  { val: 'approved_subdomains', label: 'approved_subdomains', desc: 'Restrict to approved subdomains' },
                ].map((opt) => (
                  <label
                    key={opt.val}
                    className="flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer"
                    style={{
                      borderColor: values.scopePolicy === opt.val ? palette.cyan : 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-primary)',
                    }}
                  >
                    <input
                      type="radio"
                      name="scopePolicyFocusTab"
                      checked={values.scopePolicy === opt.val}
                      onChange={() => onChange({ scopePolicy: opt.val as AuditConfigValues['scopePolicy'] })}
                      className="mt-0.5 accent-[#00D9FF]"
                    />
                    <div>
                      <div className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>{opt.label}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
              <div className="space-y-3">
                <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>URL Patterns</div>
                <div>
                  <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Include Patterns (comma separated)</label>
                  <input
                    type="text"
                    placeholder="/blog/*, /docs/*"
                    value={values.includePatterns}
                    onChange={(e) => onChange({ includePatterns: e.target.value })}
                    className="w-full rounded-lg border px-2.5 py-2"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                  />
                </div>
                <div>
                  <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>Exclude Patterns (comma separated)</label>
                  <input
                    type="text"
                    placeholder="/admin/*, /cart/*"
                    value={values.excludePatterns}
                    onChange={(e) => onChange({ excludePatterns: e.target.value })}
                    className="w-full rounded-lg border px-2.5 py-2"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                  />
                </div>
              </div>
            </div>
          )}

          {configTab === 'advanced' && (
            <div className="space-y-4">
              {isAdmin ? (
                <div className="max-w-xs">
                  <label className="block mb-1 font-medium" style={{ color: palette.violet }}>
                    R&amp;D Max Render Pages (Admin)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={values.maxRenderPages}
                    onChange={(e) => onChange({ maxRenderPages: Number(e.target.value) })}
                    className="w-full rounded-lg border px-2.5 py-2"
                    style={{ borderColor: palette.violet, backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
                  />
                </div>
              ) : null}
              <div className="seonexa-subcard rounded-xl p-4 space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Automated Security &amp; Reliability Controls
                </div>
                <p>
                  Every crawl runs inside isolated SSRF-safe network boundaries with Robots Exclusion checks, headless Chromium raw-vs-rendered DOM comparison, and deterministic Rubric v5.0.0 scoring.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between border-t px-5 py-3 text-xs"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
      >
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 font-medium transition hover:opacity-80"
          style={{ color: 'var(--text-secondary)' }}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
        <button
          type="button"
          onClick={onSubmitAudit}
          disabled={submitting}
          className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-semibold transition disabled:opacity-60"
        >
          {submitting ? 'Starting...' : 'Start Audit'} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
