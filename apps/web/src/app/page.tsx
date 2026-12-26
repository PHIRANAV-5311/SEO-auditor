'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Gauge,
  Globe,
  Layers,
  Link2,
  Mouse,
  Radar,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useTheme } from '@/components/Providers';
import { HeroGlobeCanvas } from '@/components/HeroGlobeCanvas';
import {
  AuditConfigurationPanel,
  type AuditConfigValues,
} from '@/components/AuditConfigurationPanel';
import { SeonexaCubeMark } from '@/components/SeonexaLogo';

const DEFAULT_CONFIG: AuditConfigValues = {
  maxPages: 100,
  maxDepth: 5,
  requestTimeoutMs: 15000,
  renderTimeoutMs: 25000,
  concurrency: 4,
  scopePolicy: 'same_origin',
  includePatterns: '',
  excludePatterns: '',
  deviceProfile: 'mobile',
  maxRenderPages: 15,
};

const FAQ_ITEMS = [
  {
    q: 'Does CERBOVANT fabricate scores or simulate crawler runs?',
    a: 'No. Every HTTP response, rendered Chromium DOM diff, canonical conflict, structured data check, and Lighthouse/CrUX measurement is traced directly to crawled URLs or connected provider responses. Unavailable metrics remain explicitly labeled unavailable.',
  },
  {
    q: 'How are guest audits different from registered accounts?',
    a: 'Guest sessions can launch complete audits up to 500 HTML pages immediately without configuration. Registered accounts unlock up to 10,000 HTML pages, persistent project workspaces, encrypted third-party API integrations, and historical audit comparisons.',
  },
  {
    q: 'How does CERBOVANT evaluate AI Search Readiness (AEO)?',
    a: 'CERBOVANT inspects robots policies separately across Search Indexing bots, Model Training tokens, and User-Triggered AI assistants (Googlebot, Google-Extended, GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, PerplexityBot), verifies /llms.txt, structured schema entities, and machine extractability.',
  },
  {
    q: 'Does marking a recommendation complete immediately inflate my score?',
    a: 'No. Marking a fix updates status to Completed – Unverified and models an estimated projection scenario. Measured scores update only after a fresh re-crawl confirms the issue is resolved.',
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { palette, theme } = useTheme();
  const [url, setUrl] = useState('');
  const [focused, setFocused] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [config, setConfig] = useState<AuditConfigValues>(DEFAULT_CONFIG);
  const [authInfo, setAuthInfo] = useState<{ isGuest: boolean; role?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    apiFetch<{ isGuest: boolean; role?: string }>('/api/auth/me')
      .then(setAuthInfo)
      .catch(() => setAuthInfo(null));
  }, []);

  const isAdmin = authInfo?.role === 'admin';
  const isSignedIn = Boolean(authInfo && !authInfo.isGuest);

  const scrollToSection = (id: string) => {
    if (id === 'audit-config') setConfigOpen(true);
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  const launchAudit = async () => {
    if (!url.trim()) {
      setError('Please enter a valid website URL (e.g. https://example.com).');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ audit: { id: string } }>('/api/audits', {
        method: 'POST',
        body: JSON.stringify({
          url: url.trim(),
          config: {
            maxPages: config.maxPages,
            maxDepth: config.maxDepth,
            requestTimeoutMs: config.requestTimeoutMs,
            renderTimeoutMs: config.renderTimeoutMs,
            concurrency: config.concurrency,
            scopePolicy: config.scopePolicy,
            includePatterns: config.includePatterns.split(',').map((s) => s.trim()).filter(Boolean),
            excludePatterns: config.excludePatterns.split(',').map((s) => s.trim()).filter(Boolean),
            deviceProfile: config.deviceProfile,
            ...(isAdmin ? { maxRenderPages: config.maxRenderPages } : {}),
          },
        }),
      });
      router.push(`/audits/${res.audit.id}`);
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void launchAudit();
  };

  return (
    <div className="relative overflow-x-hidden">
      {/* HERO SECTION (Panel 1 Reference) */}
      <section className="relative min-h-[calc(100vh-4.25rem)] flex flex-col justify-between">
        <div className="mx-auto w-full max-w-7xl flex-1 flex flex-col justify-center px-4 pt-8 pb-6 sm:px-6 lg:pt-10">
          <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
            {/* Left Hero Column */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="md:col-span-6 lg:col-span-6 space-y-5 relative z-20"
            >
              <div
                className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-[11px] font-mono font-medium tracking-wider uppercase"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: palette.cyan,
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: palette.green }} />
                CERBOVANT Enterprise · v5.0
              </div>

              <h1
                className="font-display text-3xl font-bold tracking-[-0.025em] leading-[1.08] sm:text-5xl xl:text-[50px]"
                style={{ color: 'var(--text-primary)' }}
              >
                The Ultimate SEO &amp; AI Search Readiness Intelligence Platform
              </h1>

              <p className="font-display text-base font-semibold sm:text-lg" style={{ color: palette.cyan }}>
                Crawl. Analyze. Score. Visualize. Optimize.
              </p>

              <p className="max-w-xl text-sm leading-relaxed sm:text-[15px]" style={{ color: 'var(--text-secondary)' }}>
                Get comprehensive insights into your website&apos;s SEO, performance, and AI search readiness — all in one powerful platform.
              </p>

              {/* Enterprise URL Command Bar */}
              <form onSubmit={handleSubmit} className="max-w-xl space-y-3 pt-1">
                <div
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border p-1.5 backdrop-blur-xl transition-all"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: focused ? palette.cyan : 'var(--border-subtle)',
                    boxShadow: focused
                      ? `0 0 0 1px ${palette.cyan}, 0 8px 24px -10px rgba(2, 132, 199, 0.35)`
                      : 'var(--card-shadow)',
                  }}
                >
                  <div className="flex flex-1 items-center gap-2.5 pl-3.5 pr-2">
                    <Link2 className="h-4 w-4 shrink-0" style={{ color: palette.cyan }} aria-hidden="true" />
                    <input
                      type="text"
                      aria-label="Enter your website URL"
                      placeholder="https://your-domain.com"
                      value={url}
                      onFocus={() => setFocused(true)}
                      onBlur={() => setFocused(false)}
                      onChange={(e) => setUrl(e.target.value)}
                      className="w-full bg-transparent py-2 text-sm focus:outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="seonexa-cta-gradient inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold transition shrink-0 disabled:opacity-60"
                  >
                    {submitting ? 'Starting...' : 'Run Audit'}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border px-3.5 py-2 text-xs"
                    style={{ borderColor: palette.red, color: palette.red, backgroundColor: 'rgba(255, 77, 101, 0.1)' }}
                  >
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={configOpen}
                    onClick={() => {
                      setConfigOpen((v) => !v);
                      if (!configOpen) scrollToSection('audit-config');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition hover:border-[var(--accent-cyan)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" style={{ color: palette.cyan }} aria-hidden="true" />
                    Advanced Settings
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${configOpen ? 'rotate-180' : ''}`} />
                  </button>
                  <span className="text-[11px] font-mono pl-1" style={{ color: 'var(--text-secondary)' }}>Try:</span>
                  {['https://beautywares.in/', 'https://shantimotors.in/', 'https://example.com/'].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setUrl(sample);
                        setError(null);
                      }}
                      className="rounded-full border px-2.5 py-1 text-[11px] font-mono transition hover:border-[var(--accent-cyan)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {sample.replace(/^https?:\/\/|\/$/g, '')}
                    </button>
                  ))}
                </div>
              </form>

              {/* Feature Indicators (Fast Crawling / Enterprise Secure / AI-Powered Insights / Evidence-Verified) */}
              <div className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4 max-w-xl text-xs">
                {[
                  { icon: Zap, label: 'Fast Crawling', color: palette.orange },
                  { icon: ShieldCheck, label: 'Enterprise Secure', color: palette.cyan },
                  { icon: BrainCircuit, label: 'AI-Powered Insights', color: palette.violet },
                  { icon: Sparkles, label: 'Evidence-Verified', color: palette.green },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="seonexa-subcard rounded-xl px-2.5 py-2 flex items-center gap-2 transition hover:border-[var(--border-strong)]"
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <Icon className="h-3.5 w-3.5" style={{ color: item.color }} aria-hidden="true" />
                      </span>
                      <span className="font-medium leading-tight text-[11px]" style={{ color: 'var(--text-primary)' }}>
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </motion.div>

            {/* Right Hero Column: Three.js 3D Digital Earth Sphere */}
            <div className="md:col-span-6 lg:col-span-6 md:-mr-6 lg:-mr-10 relative z-10">
              <HeroGlobeCanvas variant="hero" />
            </div>
          </div>
        </div>

        {/* Scroll Cue */}
        <div className="flex justify-center pb-5">
          <button
            type="button"
            onClick={() => scrollToSection('audit-config')}
            className="inline-flex flex-col items-center gap-1 text-[11px] font-medium opacity-80 hover:opacity-100 transition"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span>Scroll to explore</span>
            <Mouse className="h-4 w-4 animate-bounce" style={{ color: palette.cyan }} aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* AUDIT CONFIGURATION PANEL (Panel 6 Reference) */}
      <section id="audit-config" className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <AuditConfigurationPanel
          values={config}
          onChange={(next) => setConfig((prev) => ({ ...prev, ...next }))}
          onReset={() => setConfig(DEFAULT_CONFIG)}
          onSubmitAudit={() => void launchAudit()}
          submitting={submitting}
          isSignedIn={isSignedIn}
          isAdmin={isAdmin}
        />
      </section>

      {/* PLATFORM OVERVIEW & HOW IT WORKS */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="font-mono text-xs uppercase tracking-widest" style={{ color: palette.cyan }}>
            Multi-Stage Execution Pipeline
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            How CERBOVANT Audits Your Entire Website Infrastructure
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            From SSRF-hardened raw HTML inspection to real Chromium DOM comparison and deterministic scoring.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { step: '01', title: 'Discovery & Robots', desc: 'Evaluates robots.txt, parses XML sitemaps cleanly, and discovers internal/JS routes with normalized provenance.' },
            { step: '02', title: 'Raw HTTP Fetch', desc: 'Records status provenance, response headers, redirect chains, canonicals, and resource types inside SSRF guards.' },
            { step: '03', title: 'Chromium Render Diff', desc: 'Executes bounded headless Chromium rendering to detect JavaScript-only content, titles, headings, and schema deltas.' },
            { step: '04', title: 'Deterministic Scoring', desc: 'Computes transparent Rubric v5.0.0 pillar scores, AEO readiness, score projections, and PDF reports.' },
          ].map((item) => (
            <div key={item.step} className="seonexa-card seonexa-card-interactive rounded-2xl p-5 space-y-2">
              <span className="font-mono text-xs font-bold" style={{ color: palette.cyan }}>
                STAGE {item.step}
              </span>
              <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                {item.title}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* FIVE SEO INTELLIGENCE ENGINES */}
      <section id="engines" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="font-mono text-xs uppercase tracking-widest" style={{ color: palette.violet }}>
            Integrated Intelligence
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Five Audited Pillars in One Evidence Engine
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Wrench, color: palette.cyan, title: 'Technical SEO', desc: 'Indexability, canonical targets, redirect chains, soft-404s, sitemap health, Cloudflare email-obfuscation awareness, and root-cause link grouping.' },
            { icon: Globe, color: palette.green, title: 'On-Page SEO', desc: 'HTML semantic extraction across titles, meta descriptions, H1 hierarchy, duplicate templates, image alt attributes, and content quality heuristics.' },
            { icon: Gauge, color: palette.orange, title: 'Performance & Core Web Vitals', desc: 'Strictly separates Lighthouse laboratory runs (LCP, CLS, TBT, TTFB) from CrUX 75th percentile field measurements.' },
            { icon: Bot, color: palette.violet, title: 'AEO & AI Search Readiness', desc: 'Bot policy classification across Search, Training, and User Assistants plus /llms.txt checks, JSON-LD entity clarity, and extractability.' },
            { icon: Link2, color: palette.blue, title: 'Off-Page Backlinks', desc: 'Integrates encrypted Moz, Ahrefs, or Semrush credentials to measure referring domains, link authority, and competitor baselines honestly.' },
            { icon: Radar, color: palette.cyan, title: '3D Earth Radar & Crawler Network', desc: 'Real-time SSE link telemetry synchronized across our Three.js Earth globe, CERBOVANT ROOT robotic spider topology, and route logs.' },
          ].map((eng) => {
            const Icon = eng.icon;
            return (
              <div key={eng.title} className="seonexa-card seonexa-card-interactive rounded-2xl p-5 space-y-3">
                <div
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
                  style={{ borderColor: eng.color, backgroundColor: 'var(--bg-elevated)', color: eng.color }}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="font-display text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  {eng.title}
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {eng.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* USE CASES */}
      <section id="use-cases" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="font-mono text-xs uppercase tracking-widest" style={{ color: palette.green }}>
            Built For Precision Teams
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Platform Capabilities &amp; Use Cases
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { icon: Layers, title: 'Enterprise Engineering & DevOps', desc: 'Catch JavaScript-only canonicals, deployment regressions, broken template links, and non-origin proxy status noise before indexing drops.' },
            { icon: Activity, title: 'Technical SEO Specialists', desc: 'Inspect HTTP headers, exact DOM selectors, root-cause grouped link prevalence, and run scenario-based score impact projections.' },
            { icon: Sparkles, title: 'AI Visibility Strategists', desc: 'Verify which AI bots can crawl your site, separate training opt-outs from search access, and audit structured entity readiness.' },
          ].map((uc) => {
            const Icon = uc.icon;
            return (
              <div key={uc.title} className="seonexa-card rounded-2xl p-5 space-y-2.5">
                <Icon className="h-5 w-5" style={{ color: palette.cyan }} aria-hidden="true" />
                <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {uc.title}
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {uc.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ACCESS TIERS / PRICING SECTION */}
      <section id="pricing" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="font-mono text-xs uppercase tracking-widest" style={{ color: palette.cyan }}>
            Access &amp; Capacity Tiers
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Transparent Workspace Tiers
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              name: 'Instant Guest Audit',
              tag: 'No Sign-In Required',
              limit: 'Up to 500 HTML pages',
              features: ['Real-time SSE telemetry', 'All 5 SEO & AEO analyzers', 'Evidence viewer & PDF export', '7-day session token retention'],
              cta: 'Run Audit Above',
              href: '#audit-config',
              highlight: false,
            },
            {
              name: 'Registered Workspace',
              tag: 'Free Account',
              limit: 'Up to 10,000 HTML pages',
              features: ['Persistent multi-project history', 'Historical score comparison', 'Encrypted GSC, PSI & Backlink APIs', 'Team organization isolation'],
              cta: 'Create Workspace',
              href: '/register',
              highlight: true,
            },
            {
              name: 'Admin R&D Control',
              tag: 'Instance Master Role',
              limit: 'Custom Render & Concurrency',
              features: ['Configurable maxRenderPages up to 10,000', 'Cross-workspace telemetry & role controls', 'Rubric v5.0.0 inspection', 'Full instance audit management'],
              cta: 'Admin Sign In',
              href: '/login',
              highlight: false,
            },
          ].map((tier) => (
            <div
              key={tier.name}
              className="seonexa-card rounded-2xl p-6 flex flex-col justify-between space-y-5"
              style={tier.highlight ? { borderColor: palette.cyan } : undefined}
            >
              <div className="space-y-3">
                <div className="font-mono text-[11px] uppercase" style={{ color: palette.cyan }}>
                  {tier.tag}
                </div>
                <h3 className="font-display text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                  {tier.name}
                </h3>
                <div className="font-display text-base font-semibold" style={{ color: palette.green }}>
                  {tier.limit}
                </div>
                <ul className="space-y-2 text-xs pt-2" style={{ color: 'var(--text-secondary)' }}>
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: palette.green }} aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={tier.href}
                className={`inline-flex items-center justify-center rounded-xl py-2.5 text-xs font-semibold transition ${
                  tier.highlight ? 'seonexa-cta-gradient' : 'border hover:border-[var(--accent-cyan)]'
                }`}
                style={tier.highlight ? undefined : { borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                {tier.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ SECTION */}
      <section id="faq" className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-4">
        <h2 className="font-display text-2xl font-bold text-center" style={{ color: 'var(--text-primary)' }}>
          Frequently Asked Questions
        </h2>
        <div className="space-y-2.5">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="seonexa-card rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 px-5 py-3.5 text-left text-sm font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} style={{ color: palette.cyan }} />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ENTERPRISE FOOTER */}
      <footer className="border-t mt-8" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-secondary)' }}>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <div className="flex items-center gap-2.5">
            <SeonexaCubeMark size={20} />
            <span className="font-display font-bold" style={{ color: 'var(--text-primary)' }}>CERBOVANT</span>
            <span>· Deterministic SEO &amp; AI Search Readiness Intelligence (Rubric v5.0.0)</span>
          </div>
          <div className="flex flex-wrap gap-5">
            <Link href="/dashboard" className="hover:underline">Workspace</Link>
            <Link href="/crawler" className="hover:underline">CERBOVANTBot Specs</Link>
            <Link href="/integrations" className="hover:underline">Integrations</Link>
            <Link href="/login" className="hover:underline">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
