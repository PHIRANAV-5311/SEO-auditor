'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronUp,
  Gauge,
  Globe,
  Layers,
  Lock,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

type PageLimit = 100 | 500 | 2000 | 10000;

export default function LandingPage() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maxPages, setMaxPages] = useState<PageLimit>(100);
  const [maxDepth, setMaxDepth] = useState(5);
  const [requestTimeoutMs, setRequestTimeoutMs] = useState(15000);
  const [renderTimeoutMs, setRenderTimeoutMs] = useState(25000);
  const [concurrency, setConcurrency] = useState(4);
  const [scopePolicy, setScopePolicy] = useState<'same_origin' | 'same_registrable_domain' | 'approved_subdomains'>('same_origin');
  const [includePatterns, setIncludePatterns] = useState('');
  const [excludePatterns, setExcludePatterns] = useState('');
  const [deviceProfile, setDeviceProfile] = useState<'mobile' | 'desktop'>('mobile');
  const [maxRenderPages, setMaxRenderPages] = useState<number>(15);
  const [authInfo, setAuthInfo] = useState<{ isGuest: boolean; role?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ isGuest: boolean; role?: string }>('/api/auth/me')
      .then(setAuthInfo)
      .catch(() => setAuthInfo(null));
  }, []);

  const isAdmin = authInfo?.role === 'admin';
  const isSignedIn = Boolean(authInfo && !authInfo.isGuest);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('Please enter a valid website URL.');
      return;
    }
    setError(null);
    setSubmitting(true);

    try {
      const payload = {
        url: url.trim(),
        config: {
          maxPages,
          maxDepth,
          requestTimeoutMs,
          renderTimeoutMs,
          concurrency,
          scopePolicy,
          includePatterns: includePatterns
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          excludePatterns: excludePatterns
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          deviceProfile,
          ...(isAdmin ? { maxRenderPages } : {}),
        },
      };
      const res = await apiFetch<{ audit: { id: string } }>('/api/audits', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      router.push(`/audits/${res.audit.id}`);
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  };

  const pillars = [
    {
      icon: Layers,
      title: 'Technical & JS Rendering',
      desc: 'Raw HTTP vs Chromium DOM comparison, robots.txt, sitemaps, canonicals, and Schema.org checks.',
    },
    {
      icon: Globe,
      title: 'On-Page Content Quality',
      desc: 'Metadata, heading hierarchy, main-content extraction, near-duplicate detection, and internal link equity.',
    },
    {
      icon: Gauge,
      title: 'Core Web Vitals & Speed',
      desc: 'Separated Lighthouse lab diagnostics and CrUX p75 field data across mobile and desktop profiles.',
    },
    {
      icon: Bot,
      title: 'AEO & AI Search Readiness',
      desc: 'AI crawler access matrix, /llms.txt inspection, entity consistency, and extractability heuristics.',
    },
  ];

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[700px] -translate-x-1/2 rounded-full bg-[#00F0FF]/10 blur-[120px]" />

      <section className="mx-auto max-w-5xl px-4 pt-16 pb-20 sm:px-6 sm:pt-24">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="text-center"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#00F0FF]/30 bg-[#00F0FF]/10 px-3.5 py-1 text-xs font-medium text-[#00F0FF]">
            <Sparkles className="h-3.5 w-3.5" />
            SEONEXA V4 · Evidence-Verified Website Intelligence
          </div>

          <h1 className="mt-6 font-display text-4xl font-bold tracking-tight text-white sm:text-6xl">
            Discover what&apos;s holding your website back.
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base text-slate-300 sm:text-lg">
            Analyze technical SEO, website performance, content quality, and AI search readiness in one complete audit.
          </p>
        </motion.div>

        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className="mx-auto mt-10 max-w-3xl"
        >
          <div className="glass-card rounded-2xl p-2.5 sm:p-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                aria-label="Enter your website URL"
                placeholder="Enter your website URL"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full flex-1 rounded-xl border border-white/10 bg-[#0A0A0A]/80 px-4 py-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#00F0FF] focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-6 py-3.5 text-sm font-semibold text-[#0A0A0A] hover:bg-[#00F0FF]/90 disabled:opacity-60 transition shrink-0"
              >
                {submitting ? 'Starting Audit...' : 'Run Complete Audit'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div role="alert" className="mt-2.5 rounded-lg border border-[#FF00E5]/40 bg-[#FF00E5]/10 px-3 py-2 text-xs text-[#FF00E5]">
                {error}
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <Lock className="h-3 w-3 text-[#39FF14]" />
                SSRF-isolated crawler · No software install required
              </span>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-[#00F0FF] transition"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Advanced Settings
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>

            {showAdvanced && (
              <div className="mt-3 grid grid-cols-1 gap-3 border-t border-white/10 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-slate-400 mb-1">Crawl Page Limit</label>
                  <select
                    value={maxPages}
                    onChange={(e) => setMaxPages(Number(e.target.value) as PageLimit)}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  >
                    <option value={100}>100 pages (Default)</option>
                    <option value={500}>500 pages</option>
                    <option value={2000}>2,000 pages {isSignedIn ? '(Unlocked)' : '(Account)'}</option>
                    <option value={10000}>10,000 pages {isSignedIn ? '(Unlocked)' : '(Account)'}</option>
                  </select>
                  {!isSignedIn && (
                    <p className="mt-1 text-[10px] text-slate-400">
                      Guest limit is 500 pages. Sign in to run 2,000–10,000 page audits.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Device Profile</label>
                  <select
                    value={deviceProfile}
                    onChange={(e) => setDeviceProfile(e.target.value as 'mobile' | 'desktop')}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  >
                    <option value="mobile">Mobile (Smartphone)</option>
                    <option value="desktop">Desktop (1440x900)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Crawl Scope Policy</label>
                  <select
                    value={scopePolicy}
                    onChange={(e) =>
                      setScopePolicy(
                        e.target.value as 'same_origin' | 'same_registrable_domain' | 'approved_subdomains',
                      )
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  >
                    <option value="same_origin">Same Origin</option>
                    <option value="same_registrable_domain">Same Registrable Domain</option>
                    <option value="approved_subdomains">Approved Subdomains</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Max Depth / Concurrency</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={maxDepth}
                      onChange={(e) => setMaxDepth(Number(e.target.value))}
                      aria-label="Crawl depth"
                      className="w-1/2 rounded-lg border border-white/10 bg-[#0A0A0A] px-2 py-2 text-slate-200"
                    />
                    <input
                      type="number"
                      min={1}
                      max={isAdmin ? 25 : 15}
                      value={concurrency}
                      onChange={(e) => setConcurrency(Number(e.target.value))}
                      aria-label="Crawl concurrency"
                      className="w-1/2 rounded-lg border border-white/10 bg-[#0A0A0A] px-2 py-2 text-slate-200"
                    />
                  </div>
                </div>

                {isAdmin && (
                  <div>
                    <label className="block text-[#FF00E5] mb-1 font-medium">R&D Max Render Pages</label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={maxRenderPages}
                      onChange={(e) => setMaxRenderPages(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#FF00E5]/40 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-slate-400 mb-1">HTTP Timeout (ms)</label>
                  <input
                    type="number"
                    min={2000}
                    max={60000}
                    step={1000}
                    value={requestTimeoutMs}
                    onChange={(e) => setRequestTimeoutMs(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Render Timeout (ms)</label>
                  <input
                    type="number"
                    min={5000}
                    max={60000}
                    step={1000}
                    value={renderTimeoutMs}
                    onChange={(e) => setRenderTimeoutMs(Number(e.target.value))}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Include URL Patterns</label>
                  <input
                    type="text"
                    placeholder="/blog, /docs"
                    value={includePatterns}
                    onChange={(e) => setIncludePatterns(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Exclude URL Patterns</label>
                  <input
                    type="text"
                    placeholder="/admin, /cart"
                    value={excludePatterns}
                    onChange={(e) => setExcludePatterns(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0A0A0A] px-2.5 py-2 text-slate-200"
                  />
                </div>
              </div>
            )}
          </div>
        </motion.form>

        <div className="mt-16 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="glass-card rounded-2xl p-5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#00F0FF]/30 bg-[#00F0FF]/10 text-[#00F0FF]">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="mt-3 font-display text-sm font-semibold text-white">{item.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
